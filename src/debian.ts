import * as fs from "fs";
import * as path from "path";

// Parse data, never source /etc/os-release as shell code.
export function getDebianPlatform(release: string): string {
  const values = new Map<string, string>();
  for (const line of release.split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) {
      values.set(match[1], match[2].replace(/^(["'])(.*)\1$/, "$2"));
    }
  }
  return values.get("ID") === "debian" && values.get("VERSION_ID") === "13"
    ? "debian-13"
    : "unknown";
}

// On x86_64 Debian's t64 transition does not change libaio's ABI.
// The Oracle generic binary still requests libaio.so.1. Keep the compatibility
// name private to this tool; never change /usr/lib or the system linker config.
export function prepareDebianRuntime(
  toolPath: string,
  libaio = "/usr/lib/x86_64-linux-gnu/libaio.so.1t64",
): void {
  if (!fs.existsSync(libaio)) {
    throw new Error("Debian 13 MySQL requires libaio1t64; see the Debian prerequisites.");
  }
  const alias = path.join(toolPath, "lib", "private", "libaio.so.1");
  if (fs.existsSync(alias)) {
    return;
  }
  fs.symlinkSync(libaio, alias);
}
