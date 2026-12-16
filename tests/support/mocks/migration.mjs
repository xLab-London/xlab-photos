export function migrationClient() {
  const asset = JSON.parse(process.env.THUMBNAIL_FIXTURE_ASSET);
  return {
    from() {
      const chain = {
        select() {
          return chain;
        },
        eq() {
          return chain;
        },
        then(resolve, reject) {
          return Promise.resolve({ data: [asset], error: null }).then(resolve, reject);
        },
      };
      return chain;
    },
  };
}
