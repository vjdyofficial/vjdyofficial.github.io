let hald = new Hald(64, false);

const haldSizeSelect = document.getElementById("LUTCREATOR_HALDSIZE");
const haldGenerateButton = document.getElementById("LUTCREATOR_GENERATE");
const haldTitleInput = document.getElementById("LUTCREATOR_TITLE");

const originalImg = document.getElementById("photo");
hald.setPreview(originalImg, "LUTCREATOR_CANVAS2");

haldGenerateButton.addEventListener("click", () => {
    const lutSize = parseInt(haldSizeSelect.value);
    hald.lutSize = lutSize;
    hald.createHald(lutSize);
});

const haldExportButton = document.getElementById("LUTCREATOR_EXPORT");
haldExportButton.addEventListener("click", () => {
    const lutTitle = haldTitleInput.value || "lutCreatorJs";
    hald.exportCube(lutTitle, hald.referenceResolution, hald.lutSize);
});

const haldCheckbox = document.getElementById("LUTCREATOR_CHECKBOX");
haldCheckbox.addEventListener("change", () => {
    hald.setAtReferenceResolution = haldCheckbox.checked;
});

const haldResolutionInput = document.getElementById("LUTCREATOR_RESOLUTION");
haldResolutionInput.addEventListener("change", () => {
    const resolution = parseInt(haldResolutionInput.value);
    if (!isNaN(resolution) && resolution > 0) {
        hald.referenceResolution = resolution;
    }
});

const haldSizeInput = document.getElementById("LUTCREATOR_HALDSIZE");
haldSizeInput.addEventListener("change", () => {
    const lutSize = parseInt(haldSizeInput.value);
    if (!isNaN(lutSize) && lutSize > 0) {
        hald.lutSize = lutSize;
    }
});

const haldDownloadButton = document.getElementById("LUTCREATOR_DOWNLOAD");
haldDownloadButton.addEventListener("click", () => {
    const lutTitle = haldTitleInput.value || "lutCreatorJs";
    hald.downloadCube();
});