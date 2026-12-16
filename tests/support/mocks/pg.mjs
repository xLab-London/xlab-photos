class Pool {
  async connect() {
    return {
      async query() {
        return { rows: [], rowCount: 0 };
      },
      release() {},
    };
  }

  async end() {}
}

export default { Pool };
