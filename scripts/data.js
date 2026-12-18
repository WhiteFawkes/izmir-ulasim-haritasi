// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
export async function loadData(filename) {
  const response = await fetch(new URL('../data/' + filename, import.meta.url));
  if (!response.ok) throw new Error(filename + ' HTTP ' + response.status);
  return response.json();
}
