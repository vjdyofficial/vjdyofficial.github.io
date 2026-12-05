/* ------------------------------------------------------------------------------------
 * Worker code. It is turned into a Blob URL by the Hald class, so the heavy work
 * (building the neutral Hald, reading a Hald image, writing the .cube) runs off the main thread.
 * It must stay a standalone function: it can not use anything from the page.
 * ---------------------------------------------------------------------------------- */
function lutCreatorWorkerMain() {
    const haldSizeFor = (n) => Math.round(Math.sqrt(n ** 3));
    const isValid = (n) => {
        const h = haldSizeFor(n);
        return h * h === n ** 3;
    };

    let lastProgress = 0;
    function progress(id, value) {
        const now = Date.now();
        if (value >= 100 || now - lastProgress > 100) {
            lastProgress = now;
            self.postMessage({ id, type: "progress", value });
        }
    }

    // neutral Hald (optionally enlarged with nearest-neighbor) -> PNG blob
    async function createHald(msg) {
        const { id, lutSize, targetSize } = msg;
        const haldSize = haldSizeFor(lutSize);
        const step = 255 / (lutSize - 1);
        const total = haldSize * haldSize;
        const pixels = new Uint8ClampedArray(total * 4);

        let r = 0, g = 0, b = 0;
        for (let i = 0; i < total; i++) {
            const p = i * 4;
            pixels[p] = Math.round(step * r);
            pixels[p + 1] = Math.round(step * g);
            pixels[p + 2] = Math.round(step * b);
            pixels[p + 3] = 255;
            if (++r >= lutSize) {
                r = 0;
                if (++g >= lutSize) {
                    g = 0;
                    b++;
                }
            }
        }
        progress(id, 40);

        const native = new OffscreenCanvas(haldSize, haldSize);
        native.getContext("2d").putImageData(new ImageData(pixels, haldSize, haldSize), 0, 0);

        let out = native;
        if (targetSize && targetSize > haldSize) {
            out = new OffscreenCanvas(targetSize, targetSize);
            const ctx = out.getContext("2d");
            ctx.imageSmoothingEnabled = false; // every node stays a flat block
            ctx.drawImage(native, 0, 0, targetSize, targetSize);
        }
        progress(id, 70);

        const blob = await out.convertToBlob({ type: "image/png" });
        self.postMessage({ id, type: "done", blob });
    }

    // graded Hald image -> .cube text blob
    async function exportCube(msg) {
        const { id, file, title, atReference } = msg;

        // decoded inside the worker, no color-profile conversion (it would change the LUT values)
        const bitmap = await createImageBitmap(file, {
            colorSpaceConversion: "none",
            premultiplyAlpha: "none",
        });
        const w = bitmap.width, h = bitmap.height;
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bitmap, 0, 0);
        if (bitmap.close) bitmap.close();
        const data = ctx.getImageData(0, 0, w, h).data;
        progress(id, 10);

        const warnings = [];
        let lutSize, haldSize;
        if (atReference) {
            lutSize = Number(msg.lutSize);
            if (!Number.isInteger(lutSize) || lutSize < 2) {
                throw new Error("Reference resolution needs the cube size (N), but lutSize is " + msg.lutSize + ". Use new Hald(25, true) or exportCube(title, true, 25).");
            }
            haldSize = haldSizeFor(lutSize);
            if (!isValid(lutSize)) warnings.push("lutSize " + lutSize + " is not a perfect square, the Hald will not be exact.");
            if (w !== h) warnings.push("Image is not square (" + w + "x" + h + "), the result may be wrong.");
        } else {
            lutSize = Math.round(Math.cbrt(w * h));
            haldSize = w;
            if (w !== h || !isValid(lutSize) || haldSizeFor(lutSize) !== w) {
                warnings.push("Not a valid native Hald (" + w + "x" + h + "). Enable setAtReferenceResolution and set lutSize if this came from an editor/export.");
            }
        }

        const scale = w / haldSize;                        // 1 in default mode, 1920/haldSize in reference mode
        const rad = Math.max(0, Math.floor(scale * 0.25)); // half-size of the averaging window around the block center
        const total = lutSize ** 3;

        function sampleNode(i, j) {
            const cx = Math.round((i + 0.5) * scale - 0.5);
            const cy = Math.round((j + 0.5) * scale - 0.5);
            let r = 0, g = 0, b = 0, n = 0;
            for (let y = cy - rad; y <= cy + rad; y++) {
                if (y < 0 || y >= h) continue;
                for (let x = cx - rad; x <= cx + rad; x++) {
                    if (x < 0 || x >= w) continue;
                    const p = (y * w + x) * 4;
                    r += data[p];
                    g += data[p + 1];
                    b += data[p + 2];
                    n++;
                }
            }
            return [r / n / 255, g / n / 255, b / n / 255];
        }

        let head = "#Generated by lutCreator.js\n#Coded by SirSerch\n#https://github.com/SirSerch/LutCreatorJs\n";
        head += "TITLE " + title + "_" + lutSize + "\n";
        head += "LUT_3D_SIZE " + lutSize + "\n\n";

        const chunks = [head];
        let buf = "";
        for (let idx = 0; idx < total; idx++) { // red fastest, then green, then blue
            const c = sampleNode(idx % haldSize, Math.floor(idx / haldSize));
            buf += c[0].toFixed(6) + " " + c[1].toFixed(6) + " " + c[2].toFixed(6) + "\n";
            if ((idx & 4095) === 4095) {
                chunks.push(buf);
                buf = "";
                progress(id, 10 + Math.round((idx / total) * 85));
            }
        }
        chunks.push(buf);

        const first = sampleNode(0, 0);
        const last = sampleNode((total - 1) % haldSize, Math.floor((total - 1) / haldSize));
        const blob = new Blob(chunks, { type: "text/plain" });
        self.postMessage({ id, type: "done", blob, lutSize, warnings, first, last, nodes: total });
    }

    // ----- applying a .cube to an image -----
    let lut = null; // { size, data: Float32Array (r fastest), dmin, dmax, title }

    function parseCube(text) {
        let size = 0, title = "", data = null, count = 0, total = 0;
        let dmin = [0, 0, 0], dmax = [1, 1, 1];
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line || line.charCodeAt(0) === 35) continue; // empty or # comment
            const c = line.charCodeAt(0);
            if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) { // data line
                if (!data) throw new Error("Data found before LUT_3D_SIZE (line " + (i + 1) + ").");
                if (count < total) {
                    const parts = line.split(/\s+/);
                    if (parts.length < 3) throw new Error("Bad data line " + (i + 1) + ".");
                    const o = count * 3;
                    data[o] = parseFloat(parts[0]);
                    data[o + 1] = parseFloat(parts[1]);
                    data[o + 2] = parseFloat(parts[2]);
                }
                count++;
                continue;
            }
            const parts = line.split(/\s+/);
            const key = parts[0].toUpperCase();
            if (key === "TITLE") title = line.slice(5).trim().replace(/^"|"$/g, "");
            else if (key === "LUT_3D_SIZE") {
                size = parseInt(parts[1], 10);
                if (!(size >= 2 && size <= 256)) throw new Error("Bad LUT_3D_SIZE: " + parts[1]);
                total = size ** 3;
                data = new Float32Array(total * 3);
            } else if (key === "LUT_1D_SIZE") throw new Error("1D LUTs are not supported, use a 3D .cube.");
            else if (key === "DOMAIN_MIN") dmin = parts.slice(1, 4).map(Number);
            else if (key === "DOMAIN_MAX") dmax = parts.slice(1, 4).map(Number);
            else if (key === "LUT_3D_INPUT_RANGE") {
                const a = Number(parts[1]), b = Number(parts[2]);
                dmin = [a, a, a];
                dmax = [b, b, b];
            }
        }
        if (!data) throw new Error("No LUT_3D_SIZE found. Is this a 3D .cube file?");
        if (count !== total) throw new Error("Expected " + total + " data lines for size " + size + ", found " + count + ".");
        for (let k = 0; k < 3; k++) {
            if (!Number.isFinite(dmin[k]) || !Number.isFinite(dmax[k]) || dmax[k] <= dmin[k]) throw new Error("Bad DOMAIN_MIN / DOMAIN_MAX.");
        }
        for (let k = 0; k < data.length; k++) {
            if (Number.isNaN(data[k])) throw new Error("The data contains a value that is not a number.");
        }
        return { size, data, dmin, dmax, title };
    }

    async function loadCube(msg) {
        const text = msg.text !== undefined ? msg.text : await msg.file.text();
        lut = parseCube(text);
        self.postMessage({ id: msg.id, type: "done", size: lut.size, title: lut.title });
    }

    // trilinear interpolation, in place on the pixels
    async function applyCube(msg) {
        const { id, bitmap } = msg;
        if (!lut) throw new Error("No cube loaded. Call loadCube() first.");
        const k = msg.intensity === undefined ? 1 : msg.intensity;
        const w = bitmap.width, h = bitmap.height;

        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        if (bitmap.close) bitmap.close();
        const img = ctx.getImageData(0, 0, w, h);
        const px = img.data;

        const N = lut.size, d = lut.data;
        const sG = N * 3, sB = N * N * 3;

        // one table per channel: lower node index and fraction for each 8-bit value
        function axis(c) {
            const idx = new Uint16Array(256), frac = new Float32Array(256);
            const span = lut.dmax[c] - lut.dmin[c];
            for (let v = 0; v < 256; v++) {
                let x = (v / 255 - lut.dmin[c]) / span;
                x = Math.min(1, Math.max(0, x)) * (N - 1);
                let i = Math.floor(x);
                if (i > N - 2) i = N - 2;
                idx[v] = i;
                frac[v] = x - i;
            }
            return [idx, frac];
        }
        const [ri, rf] = axis(0), [gi, gf] = axis(1), [bi, bf] = axis(2);

        for (let y = 0; y < h; y++) {
            let p = y * w * 4;
            for (let x = 0; x < w; x++, p += 4) {
                const r = px[p], g = px[p + 1], b = px[p + 2];
                const base = bi[b] * sB + gi[g] * sG + ri[r] * 3;
                const fr = rf[r], fg = gf[g], fb = bf[b];
                for (let c = 0; c < 3; c++) {
                    const o = base + c;
                    const c000 = d[o], c100 = d[o + 3], c010 = d[o + sG], c110 = d[o + sG + 3];
                    const c001 = d[o + sB], c101 = d[o + sB + 3], c011 = d[o + sB + sG], c111 = d[o + sB + sG + 3];
                    const c00 = c000 + (c100 - c000) * fr, c10 = c010 + (c110 - c010) * fr;
                    const c01 = c001 + (c101 - c001) * fr, c11 = c011 + (c111 - c011) * fr;
                    const c0 = c00 + (c10 - c00) * fg, c1 = c01 + (c11 - c01) * fg;
                    const out = (c0 + (c1 - c0) * fb) * 255;
                    const orig = c === 0 ? r : c === 1 ? g : b;
                    px[p + c] = k >= 1 ? out : orig + (out - orig) * k; // Uint8ClampedArray clamps and rounds
                }
            }
            if ((y & 63) === 63) progress(id, Math.round((y / h) * 100));
        }

        ctx.putImageData(img, 0, 0);
        const result = canvas.transferToImageBitmap();
        self.postMessage({ id, type: "done", bitmap: result }, [result]);
    }

    self.onmessage = async (e) => {
        const msg = e.data;
        try {
            if (msg.type === "create") await createHald(msg);
            else if (msg.type === "cube") await exportCube(msg);
            else if (msg.type === "parseCube") await loadCube(msg);
            else if (msg.type === "apply") await applyCube(msg);
            else throw new Error("Unknown job: " + msg.type);
        } catch (err) {
            self.postMessage({ id: msg.id, type: "error", message: String((err && err.message) || err) });
        }
    };
}

class Hald {
    /**
     * @param {number} lutSize  cube size N. Must be a perfect square (16, 25, 36, 49, 64...)
     *                          so the Hald image is a whole number of pixels (sqrt(N^3)).
     * @param {boolean} setAtReferenceResolution  true = use the 1920 reference resolution,
     *                          false = use the default size from lutSize.
     */
    constructor(lutSize, setAtReferenceResolution = false) {
        this.lutSize = lutSize;
        this.referenceResolution = 1920;
        this.setAtReferenceResolution = setAtReferenceResolution;
        this.alerts = true;       // alert() at the top of createHald / exportCube
        this.onProgress = null;   // optional: (percent 0-100) => {}

        this._worker = null;
        this._workerUrl = null;
        this._pending = new Map();
        this._nextId = 1;

        this.cubeInfo = null;     // { size, title } of the .cube loaded for applyCube()
        this._applyToken = 0;

        this.previewSource = null;  // the UNGRADED image (canvas, <img> or its id) the cube is previewed on
        this.previewTarget = null;  // the second canvas (element or its id) that shows the graded result
        this.autoDownload = false;  // true = exportCube also downloads the .cube right away
        this.lastCube = null;       // { blob, lutSize, title, filename } of the last exportCube()
    }

    setReferenceResolution(enabled = true) {
        this.setAtReferenceResolution = !!enabled;
    }

    // native Hald size for a cube size: sqrt(N^3). 16 -> 64, 25 -> 125, 36 -> 216, 64 -> 512
    static haldSizeFor(lutSize) {
        return Math.round(Math.sqrt(lutSize ** 3));
    }

    static isValidLutSize(lutSize) {
        const haldSize = Hald.haldSizeFor(lutSize);
        return haldSize * haldSize === lutSize ** 3;
    }

    // ---------- worker plumbing ----------

    _getWorker() {
        if (this._worker) return this._worker;
        if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
            throw new Error("This browser needs Web Worker and OffscreenCanvas support.");
        }
        const source = "(" + lutCreatorWorkerMain.toString() + ")();";
        this._workerUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        const worker = new Worker(this._workerUrl);

        worker.onmessage = (e) => {
            const msg = e.data;
            const job = this._pending.get(msg.id);
            if (!job) return;
            if (msg.type === "progress") {
                if (this.onProgress) this.onProgress(msg.value);
                return;
            }
            this._pending.delete(msg.id);
            if (msg.type === "error") job.reject(new Error(msg.message));
            else job.resolve(msg);
        };
        worker.onerror = (e) => {
            for (const job of this._pending.values()) job.reject(new Error(e.message || "Worker error"));
            this._pending.clear();
        };

        this._worker = worker;
        return worker;
    }

    _request(message, transfer) {
        const worker = this._getWorker();
        const id = this._nextId++;
        return new Promise((resolve, reject) => {
            this._pending.set(id, { resolve, reject });
            worker.postMessage(Object.assign({}, message, { id }), transfer || []);
        });
    }

    // stops the worker, call it when you no longer need this Hald
    dispose() {
        if (this._worker) this._worker.terminate();
        if (this._workerUrl) URL.revokeObjectURL(this._workerUrl);
        this._worker = null;
        this._workerUrl = null;
        this._pending.clear();
        this.cubeInfo = null;
    }

    // ---------- helpers ----------

    // waits until the browser has painted a frame (used right after alert())
    static nextFrame() {
        return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    }

    _fail(message) {
        console.error(message);
        if (typeof alert === "function") alert(message);
    }

    notify(message) {
        if (this.alerts && typeof alert === "function") alert(message);
    }

    static download(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    // shows the result in <canvas id="LUTCREATOR_CANVAS"> if the page has one
    async _preview(blob) {
        const canvas = document.getElementById("LUTCREATOR_CANVAS");
        if (!canvas) return;
        const bitmap = await createImageBitmap(blob);
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
    }

    // ---------- neutral Hald ----------

    async createHald(lutSize, atReference) {
        if (!lutSize) lutSize = this.lutSize;
        if (atReference === undefined) atReference = this.setAtReferenceResolution;

        // alert at the top, then wait one frame so the page is not frozen on the dialog
        this.notify("Creating the neutral Hald for LUT size " + lutSize + (atReference ? " at " + this.referenceResolution + "px" : "") + ". Please wait, the download starts when it is done.");
        await Hald.nextFrame();

        try {
            if (!Hald.isValidLutSize(lutSize)) {
                console.warn("lutSize " + lutSize + " is not a perfect square, the Hald will not be exact. Use 16, 25, 36, 49, 64...");
            }
            const haldSize = Hald.haldSizeFor(lutSize);

            let targetSize = haldSize;
            let suffix = "";
            if (atReference) {
                if (haldSize > this.referenceResolution) {
                    console.warn("Hald (" + haldSize + "px) is bigger than " + this.referenceResolution + "px, using the default size.");
                } else {
                    targetSize = this.referenceResolution;
                    suffix = "_" + this.referenceResolution;
                }
            }

            const result = await this._request({ type: "create", lutSize, targetSize });
            await this._preview(result.blob);
            Hald.download(result.blob, "Neutral_" + lutSize + suffix + ".png");
        } catch (err) {
            console.error(err);
            this.notify("Could not create the Hald: " + err.message);
        }
    }

    // ---------- applying a .cube to a canvas ----------

    /** Loads a .cube (File/Blob or its text) into the worker. Returns { size, title } or null. */
    async loadCube(fileOrText) {
        try {
            const message = typeof fileOrText === "string"
                ? { type: "parseCube", text: fileOrText }
                : { type: "parseCube", file: fileOrText };
            const res = await this._request(message);
            this.cubeInfo = { size: res.size, title: res.title };
            return this.cubeInfo;
        } catch (err) {
            this.cubeInfo = null;
            this._fail("Could not read the .cube: " + err.message);
            return null;
        }
    }

    /** Opens the file picker for a .cube and loads it. Call it from a click. */
    pickCube() {
        return new Promise((resolve) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".cube,text/plain";
            input.onchange = () => resolve(input.files && input.files[0] ? this.loadCube(input.files[0]) : null);
            input.oncancel = () => resolve(null);
            input.click();
        });
    }

    /**
     * Applies the loaded .cube to an image and draws the result on a canvas.
     * @param source     canvas, <img>, ImageBitmap, or a File/Blob (the source is never changed)
     * @param target     canvas to draw on. Defaults to the source when the source is a canvas.
     *                   Without a target the result ImageBitmap is returned (close() it when done).
     * @param intensity  0 to 1, how strongly the grade is mixed in (default 1)
     * If a newer call starts before an older one finishes, the older result is dropped,
     * so it is safe to call this straight from a slider.
     */
    async applyCube(source, target, intensity = 1) {
        if (!this.cubeInfo) {
            this._fail("Load a .cube first: await hald.pickCube() or await hald.loadCube(file).");
            return null;
        }
        if (!target && typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) target = source;
        const k = Number.isFinite(Number(intensity)) ? Math.min(1, Math.max(0, Number(intensity))) : 1;
        const token = ++this._applyToken;
        try {
            // always a copy, so the worker can take it without destroying the caller's image
            const bitmap = source instanceof Blob
                ? await createImageBitmap(source, { colorSpaceConversion: "none", premultiplyAlpha: "none" })
                : await createImageBitmap(source);
            const result = await this._request({ type: "apply", bitmap, intensity: k }, [bitmap]);
            if (token !== this._applyToken) {
                result.bitmap.close();
                return null; // a newer call replaced this one
            }
            if (!target) return result.bitmap;
            target.width = result.bitmap.width;
            target.height = result.bitmap.height;
            const ctx = target.getContext("2d");
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(result.bitmap, 0, 0);
            result.bitmap.close();
            return target;
        } catch (err) {
            this._fail("Could not apply the .cube: " + err.message);
            return null;
        }
    }

    // ---------- Hald -> .cube ----------

    /**
     * Reads a graded Hald image and makes a .cube. The file is kept in this.lastCube, applied to
     * the preview canvas, and only saved when you call downloadCube() (or set autoDownload = true).
     * - default mode: the image must be a native Hald (width = height = sqrt(N^3)); N is detected.
     * - reference mode: the image can be any square size (e.g. 1920 from InShot);
     *   N comes from this.lutSize and each node is sampled from the center of its block.
     */
    exportCube(lutTitle, atReference, lutSize) {
        if (!lutTitle) lutTitle = "lutCreatorJs";
        if (atReference === undefined) atReference = this.setAtReferenceResolution;
        if (!lutSize) lutSize = this.lutSize;
        const self = this;

        // a 1920px image does not tell the cube size, so reference mode needs lutSize
        if (atReference && (!Number.isInteger(Number(lutSize)) || Number(lutSize) < 2)) {
            this._fail("Reference resolution needs the cube size (N). Use new Hald(25, true) or exportCube(title, true, 25).");
            return Promise.resolve(null);
        }

        async function loadFile(file, title) {
            // alert at the top of the work. It is shown after the file is picked, because the
            // file chooser needs a fresh click and a waiting alert would use that up
            self.notify("Converting the Hald to a .cube file. Please wait, the preview shows when it is done. Then call downloadCube() to save it.");
            await Hald.nextFrame();
            try {
                const result = await self._request({
                    type: "cube",
                    file,
                    title,
                    atReference,
                    lutSize,
                });
                result.warnings.forEach((w) => console.warn(w));
                console.log("lutSize", result.lutSize, "nodes", result.nodes,
                    "first", result.first.map((v) => v.toFixed(4)).join(" "),
                    "last", result.last.map((v) => v.toFixed(4)).join(" "));

                const filename = title + "_" + result.lutSize + ".cube";
                self.lastCube = { blob: result.blob, lutSize: result.lutSize, title, filename };

                // the finished .cube is read back and applied, so the preview shows what the file really does
                const info = await self.loadCube(result.blob);
                if (info) await self.previewCube();

                if (self.autoDownload) Hald.download(result.blob, filename);
                return self.lastCube;
            } catch (err) {
                console.error(err);
                self._fail("Could not convert the image: " + err.message);
                return null;
            }
        }

        // resolves with this.lastCube when the conversion and the preview are done (null if cancelled or failed)
        return new Promise((resolve) => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/*";
            input.onchange = () => {
                if (input.files && input.files[0]) loadFile(input.files[0], lutTitle).then(resolve);
                else resolve(null);
            };
            input.oncancel = () => resolve(null);
            input.click();
        });
    }

    // ---------- preview and download of the last .cube ----------

    _el(x) {
        return typeof x === "string" ? document.getElementById(x) : x;
    }

    /** previewSource = the ungraded image, previewTarget = the second canvas (elements or ids) */
    setPreview(source, target) {
        this.previewSource = source;
        this.previewTarget = target;
    }

    /** Applies the loaded .cube to previewSource and draws it on previewTarget. */
    async previewCube(intensity = 1) {
        const source = this._el(this.previewSource);
        const target = this._el(this.previewTarget);
        if (!source || !target) {
            console.warn("No preview: set hald.previewSource (the ungraded image) and hald.previewTarget (the second canvas), or call hald.setPreview(source, target).");
            return null;
        }
        if (source === target) {
            this._fail("previewSource and previewTarget must be different canvases, otherwise the grade would be applied again and again.");
            return null;
        }
        return this.applyCube(source, target, intensity);
    }

    /** Downloads the .cube made by the last exportCube(). */
    downloadCube(filename) {
        if (!this.lastCube) {
            this._fail("No .cube yet. Run exportCube() first.");
            return false;
        }
        if (filename && !/\.cube$/i.test(filename)) filename += ".cube";
        Hald.download(this.lastCube.blob, filename || this.lastCube.filename);
        return true;
    }
}