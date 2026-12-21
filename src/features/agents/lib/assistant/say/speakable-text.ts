// The speech engine ends a sentence at every full stop, so "5.5" is read as "5" and then "5".
export const speakableText = (text: string) => text.replace(/(\d)\.(?=\d)/g, "$1 point ");
