export async function getItemAsync(k){return window.BiteStore.read(k)}
export async function setItemAsync(k,v){if(!window.BiteStore.save(k,v))throw Error('Could not save on phone.')}
export async function deleteItemAsync(k){window.BiteStore.remove(k)}
