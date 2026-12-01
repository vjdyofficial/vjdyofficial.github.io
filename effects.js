const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioContext = new AudioContext();

const pitchShiftSlider = document.getElementById('pitchShiftSlider');
const audioElement = document.getElementById('audioElement');

const sourceNode = audioContext.createMediaElementSource(audioElement);
const pitchShiftNode = new PitchShift(audioContext, { pitch: 0, fftSize: 2048, overlap: 4,});

sourceNode.connect(pitchShiftNode);
pitchShiftNode.connect(audioContext.destination);

pitchShiftSlider.addEventListener('input', () => {
  const pitchValue = parseFloat(pitchShiftSlider.value);
  pitchShiftNode.transpose = pitchValue;
});