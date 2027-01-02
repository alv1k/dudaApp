const databases = new Map();

function getDatabase(name) {
  if (!databases.has(name)) {
    databases.set(name, new Map());
  }
  return databases.get(name);
}

function normalizeSql(sql) {
  return String(sql || '').replace(/\s+/g, ' ').trim();
}

function executeOn(name, sql, params = []) {
  const store = getDatabase(name);
  const query = normalizeSql(sql);

  if (/^PRAGMA /i.test(query) || /^CREATE TABLE /i.test(query)) {
    return { rows: [], rowsAffected: 0 };
  }
  if (/^(BEGIN|COMMIT|ROLLBACK)/i.test(query)) {
    return { rows: [], rowsAffected: 0 };
  }
  if (/^SELECT value FROM kv WHERE key = \?$/i.test(query)) {
    const key = params[0];
    return store.has(key)
      ? { rows: [{ value: store.get(key) }], rowsAffected: 0 }
      : { rows: [], rowsAffected: 0 };
  }
  if (/^SELECT key FROM kv$/i.test(query)) {
    return { rows: Array.from(store.keys()).map(key => ({ key })), rowsAffected: 0 };
  }
  if (/^INSERT OR REPLACE INTO kv /i.test(query)) {
    store.set(params[0], String(params[1]));
    return { rows: [], rowsAffected: 1 };
  }
  if (/^DELETE FROM kv WHERE key = \?$/i.test(query)) {
    const existed = store.delete(params[0]);
    return { rows: [], rowsAffected: existed ? 1 : 0 };
  }
  if (/^DELETE FROM kv$/i.test(query)) {
    const count = store.size;
    store.clear();
    return { rows: [], rowsAffected: count };
  }
  throw new Error(`op-sqlite mock: unsupported SQL: ${query}`);
}

function createDb(name) {
  return {
    name,
    execute: async (sql, params) => executeOn(name, sql, params),
    executeSync: (sql, params) => executeOn(name, sql, params),
    transaction: async fn => {
      let finalized = false;
      await fn({
        execute: async (sql, params) => executeOn(name, sql, params),
        commit: async () => {
          finalized = true;
          return { rows: [], rowsAffected: 0 };
        },
        rollback: async () => {
          finalized = true;
          return { rows: [], rowsAffected: 0 };
        },
      });
      return finalized;
    },
    close: () => {},
    delete: () => getDatabase(name).clear(),
  };
}

function open(params = {}) {
  return createDb(params.name || 'default.db');
}

function __resetAllForTests() {
  databases.clear();
}

module.exports = {
  open,
  __resetAllForTests,
};
