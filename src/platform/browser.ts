export interface ExtensionApi {
  runtime: any;
  storage: any;
  tabs: any;
  scripting: any;
  downloads: any;
  commands: any;
  permissions: any;
  windows: any;
}

export function browserApi(): ExtensionApi {
  const root = globalThis as { browser?: ExtensionApi; chrome?: ExtensionApi };
  if (!root.browser && root.chrome) root.browser = root.chrome;
  if (!root.browser?.runtime) throw new Error("Bilingual Hero is running outside the extension.");
  return root.browser;
}
