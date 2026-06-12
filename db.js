// Tiny IndexedDB wrapper. Clothing photos live in the browser, so there are no
// servers, accounts, or storage bills — and your wardrobe stays private.

const DB_NAME = "outfit-studio";
const STORE = "items";
const VERSION = 1;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function putItem(item) {
  const db = await open();
  try {
    await run(db, "readwrite", (store) => store.put(item));
  } finally {
    db.close();
  }
}

export async function getAllItems() {
  const db = await open();
  try {
    const items = await new Promise((resolve, reject) => {
      const store = db.transaction(STORE, "readonly").objectStore(STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } finally {
    db.close();
  }
}

export async function deleteItem(id) {
  const db = await open();
  try {
    await run(db, "readwrite", (store) => store.delete(id));
  } finally {
    db.close();
  }
}
