import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as semver from "semver";
import { getDebianPlatform, prepareDebianRuntime } from "../src/debian.js";
import versions from "../versions/mysql-debian.json" with { type: "json" };

describe("Debian platform", () => {
  it.each([
    ["ID=debian\nVERSION_ID=13\n", "debian-13"],
    ['ID="debian"\nVERSION_ID="13"\n', "debian-13"],
    ["ID='debian'\r\nVERSION_ID='13'\r\n", "debian-13"],
    ["ID=ubuntu\nID_LIKE=debian\nVERSION_ID=13\n", "unknown"],
    ["ID=debian\nVERSION_ID=12\n", "unknown"],
    ["ID=debian\nVERSION_ID=14\n", "unknown"],
    ["", "unknown"],
  ])("detects %s", (release, expected) => {
    expect(getDebianPlatform(release)).toBe(expected);
  });
});

describe("Debian binary catalogue", () => {
  it("uses a pinned official MySQL 8.4 archive and SHA-256", () => {
    expect(versions).toHaveLength(1);
    expect(versions[0].os).toBe("debian-13");
    expect(versions[0].arch).toBe("x64");
    expect(semver.satisfies(versions[0].version, "8.4")).toBe(true);
    expect(versions[0].url).toMatch(/^https:\/\/cdn\.mysql\.com\/archives\/mysql-8\.4\//);
    expect(versions[0].sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(versions[0].archiveFormat).toBe("oracle-tar-xz");
  });
});

describe("Debian libaio compatibility", () => {
  let temp: string;
  beforeEach(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "mysql-debian-test-"));
    fs.mkdirSync(path.join(temp, "lib", "private"), { recursive: true });
  });
  afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));
  it("creates an idempotent tool-local alias, not a system alias", () => {
    const library = path.join(temp, "libaio.so.1t64");
    fs.writeFileSync(library, "");
    prepareDebianRuntime(temp, library);
    prepareDebianRuntime(temp, library);
    expect(fs.readlinkSync(path.join(temp, "lib", "private", "libaio.so.1"))).toBe(library);
  });
  it("fails clearly when libaio1t64 is absent", () => {
    expect(() => prepareDebianRuntime(temp, path.join(temp, "missing"))).toThrow("libaio1t64");
    expect(fs.existsSync(path.join(temp, "lib", "private", "libaio.so.1"))).toBe(false);
  });
});
