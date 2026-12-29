// Some systems give FLAC, AIFF and other audio files an empty MIME type
const AUDIO_EXTENSION = /\.(mp3|wav|flac|m4a|aac|ogg|oga|opus|aif|aiff|webm)$/i;

export const isAudioFile = (file: File) =>
  file.type.startsWith('audio/') || (file.type === '' && AUDIO_EXTENSION.test(file.name));
