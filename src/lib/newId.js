// Unique ids for designs, slides and elements. Its own tiny module so code that only needs an id
// (store.js, on the home page) does not pull the whole slide-template catalog into the first bundle.
let uid = 0
export const newId = (p = 'id') => `${p}-${Date.now().toString(36)}-${(uid++).toString(36)}`
