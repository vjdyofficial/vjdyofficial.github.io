let hald = new Hald();

const haldSizeSelect = document.getElementById("LUTCREATOR_HALDSIZE");
const haldGenerateButton = document.getElementById("LUTCREATOR_GENERATE");
const haldTitleInput = document.getElementById("LUTCREATOR_TITLE");

haldGenerateButton.addEventListener("click", () => {
    const lutSize = parseInt(haldSizeSelect.value);
    hald.lutSize = lutSize;
    hald.createHald(lutSize);
});

const haldExportButton = document.getElementById("LUTCREATOR_EXPORT");
haldExportButton.addEventListener("click", () => {
    const lutTitle = haldTitleInput.value || "lutCreatorJs";
    hald.exportCube(lutTitle);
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