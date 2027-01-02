const databases = new Map();

class Storage {
  constructor(options = {}) {
    this.name = options.name || 'mock.db';
    if (!databases.has(this.name)) {
      databases.set(this.name, new Map());
    }
    this._store = databases.get(this.name);
  }

  async getItem(key) {
    return this._store.has(key) ? this._store.get(key) : undefined;
  }

  getItemSync(key) {
    return this._store.has(key) ? this._store.get(key) : undefined;
  }

  async setItem(key, value) {
    this._store.set(key, String(value));
  }

  setItemSync(key, value) {
    this._store.set(key, String(value));
  }

  async removeItem(key) {
    this._store.delete(key);
  }

  removeItemSync(key) {
    this._store.delete(key);
  }

  async clear() {
    this._store.clear();
  }

  clearSync() {
    this._store.clear();
  }

  getAllKeys() {
    return Array.from(this._store.keys());
  }

  delete() {
    this._store.clear();
  }

  async close() {}

  closeSync() {}
}

function __resetAllForTests() {
  databases.clear();
}

module.exports = {
  Storage,
  __resetAllForTests,
};
