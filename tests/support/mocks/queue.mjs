export async function mediaQueue() {
  return {
    async work(_name, _options, handler) {
      globalThis.__xlabMediaHandler = handler;
    },
    async stop() {},
    async send() {},
  };
}
