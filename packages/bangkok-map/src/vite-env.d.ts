declare module "virtual:rule-bundle" {
  const bundle: { url: string; sha256: string; id: string; version: string; contextSha256: string };
  export default bundle;
}
