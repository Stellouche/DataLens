const MAX_FILE_SIZE = 10_000_000;

export function validateSelection(files: FileList) {
  if (files.length !== 1) return 'multiple';
  const file = files[0];
  if (!/\.(csv|xlsx)$/i.test(file.name)) return 'invalid';
  if (file.size === 0) return 'empty';
  if (file.size > MAX_FILE_SIZE) return 'large';
  return null;
}
