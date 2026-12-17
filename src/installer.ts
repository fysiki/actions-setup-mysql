import * as core from "@actions/core";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as semver from "semver";
import * as crypto from "crypto";
import * as tc from "@actions/tool-cache";
import mysqlVersions from "../versions/mysql.json" with { type: "json" };
import debianVersions from "../versions/mysql-debian.json" with { type: "json" };
import { getDebianPlatform, prepareDebianRuntime } from "./debian.js";
import mariadbVersions from "../versions/mariadb.json" with { type: "json" };

const osPlat = os.platform();
const osArch = os.arch();
const virtualEnv = getVirtualEnvironmentName();

interface Version {
  distribution: string;
  arch: string;
  os: string;
  sha256: string;
  url: string;
  version: string;
  archiveFormat?: string;
}

export interface MySQL {
  distribution: string;
  version: string;
  toolPath: string;
}

function determineVersion(distribution: string, version: string): Version {
  if (version.startsWith("mysql-")) {
    distribution = "mysql";
    version = version.substring("mysql-".length);
  } else if (version.startsWith("mariadb-")) {
    distribution = "mariadb";
    version = version.substring("mariadb-".length);
  }
  const availableVersions =
    distribution === "mysql"
      ? virtualEnv === "debian-13"
        ? debianVersions
        : mysqlVersions
      : mariadbVersions;
  for (const v of availableVersions) {
    if (
      v.arch == osArch &&
      (v.os == osPlat || v.os == virtualEnv) &&
      semver.satisfies(v.version, version)
    ) {
      return v;
    }
  }
  throw new Error(`No ${distribution} ${version} binary for ${virtualEnv}/${osArch} (${osPlat})`);
}

export async function getMySQL(
  distribution: string,
  version: string,
  githubToken: string,
): Promise<MySQL> {
  const selected = determineVersion(distribution, version);

  // check cache
  let toolPath: string;
  const cacheName =
    selected.os === "debian-13" ? `${selected.distribution}-debian-13` : selected.distribution;
  toolPath = tc.find(cacheName, selected.version);

  if (!toolPath) {
    // download, extract, cache
    toolPath = await acquireMySQL(selected, cacheName);
    core.debug(`MySQL tool is cached under ${toolPath}`);
  }

  //
  // prepend the tools path. instructs the agent to prepend for future tasks
  //
  if (selected.os === "debian-13") {
    prepareDebianRuntime(toolPath);
  }
  const bin = path.join(toolPath, "bin");
  core.addPath(bin);

  return { distribution: selected.distribution, version: selected.version, toolPath };
}

async function acquireMySQL(version: Version, cacheName: string): Promise<string> {
  //
  // Download - a tool installer intimately knows how to get the tool (and construct urls)
  //
  let downloadPath: string | null = null;
  try {
    core.info(`downloading from ${version.url}`);
    downloadPath = await tc.downloadTool(version.url);
  } catch (error) {
    if (error instanceof Error) {
      core.info(error.message);
    } else {
      core.info(`${error}`);
    }

    throw new Error(`Failed to download version ${version}: ${error}`);
  }

  //
  // Verify SHA256
  //
  const hash = await calculateDigest(downloadPath, "sha256");
  if (hash !== version.sha256) {
    throw new Error(
      `Hash for downloaded MySQL version ${version.version} (${hash}) does not match expected value (${version.sha256})`,
    );
  }

  //
  // Oracle generic archives have one top-level directory, unlike build-mysql.
  //
  const extPath =
    version.archiveFormat === "oracle-tar-xz"
      ? await tc.extractTar(downloadPath, "", ["-xJ", "--strip-components=1"])
      : version.url.endsWith(".zip")
        ? await tc.extractZip(downloadPath)
        : await tc.extractTar(downloadPath, "", [
            "--use-compress-program",
            "zstd -d --long=30",
            "-x",
          ]);

  if (version.archiveFormat === "oracle-tar-xz") {
    for (const program of ["mysql", "mysqld", "mysqladmin"]) {
      if (!fs.existsSync(path.join(extPath, "bin", program))) {
        throw new Error(`MySQL archive is missing bin/${program}`);
      }
    }
  }
  return await tc.cacheDir(extPath, cacheName, version.version);
}

async function calculateDigest(filename: string, algorithm: string): Promise<string> {
  const hash = await new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash(algorithm);
    const stream = fs.createReadStream(filename);
    stream.on("data", (data) => hash.update(data));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", (err) => reject(err));
  });
  return hash;
}

function getImageOS(): string {
  return process.env["ImageOS"] || "unknown";
}

function getVirtualEnvironmentName(): string {
  if (osPlat === "linux" && fs.existsSync("/etc/os-release")) {
    const debian = getDebianPlatform(fs.readFileSync("/etc/os-release", "utf8"));
    if (debian !== "unknown") {
      return debian;
    }
  }
  const imageOS = getImageOS();

  let match = imageOS.match(/^ubuntu(\d+)/); // e.g. ubuntu18
  if (match) {
    return `ubuntu-${match[1]}.04`;
  }

  match = imageOS.match(/^macos(\d{2})(\d+)?/); // e.g. macos1015, macos11
  if (match) {
    return `macos-${match[1]}.${match[2] || "0"}`;
  }

  match = imageOS.match(/^win(\d+)/); // e.g. win19
  if (match) {
    return `windows-20${match[1]}`;
  }

  return "unknown";
}
