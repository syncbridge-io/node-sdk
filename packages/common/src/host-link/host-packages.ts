import semver from 'semver';

/*
 * Packages a host installs from the registry: it asks Console for a plan -
 * the version of what it wants, the registry packages it needs that it
 * has not - each one it may download (public, or its workspace's), each
 * with its size, its hash and a short-lived link to it. Asked by the host,
 * with a token it signs (HOST_TOKEN_HEADER).
 */

/** Where, under Console's API, a host's packages are planned */
export const HOST_PACKAGES_PATH = 'host/packages';

/** What a host asks to install */
export interface HostPackagesResolveRequest {
  /** `@org/name` */
  name: string;
  /** Its versions taken: "^2.0.0"; none, the newest */
  range?: string;
  /** What it has: each package's versions installed */
  installed?: Record<string, string[]>;
  /** What it provides the packages as peers: versions it cannot take not planned */
  host?: HostProvides;
}

/**
 * The npm packages a host provides its registry packages as peers - the
 * SDK's, `@syncbridge/common` and the like - each with its version: a
 * version peering on a newer one than the host has cannot run there, and
 * is not offered to it
 */
export type HostProvides = Record<string, string>;

/**
 * The peers of a version the host does not satisfy: each named with the
 * range it asks. Only the peers the host names are judged; any other is
 * left to the host's own check as it installs.
 */
export function unmetPeers(
  peers: Record<string, string> | undefined,
  host: HostProvides | undefined,
): Record<string, string> {
  const unmet: Record<string, string> = {};
  for (const [name, range] of Object.entries(peers || {})) {
    const version = host?.[name];
    if (
      version &&
      !semver.satisfies(version, range, { includePrerelease: true })
    )
      unmet[name] = range;
  }
  return unmet;
}

/** A package of the plan, to be installed in its turn */
export interface HostPackagePlanItem {
  name: string;
  version: string;
  size: number;
  /** SHA-256 of its archive, hex: checked before it is installed */
  sha256: string;
  /** Where it is read, relative to Console's API; a few minutes good */
  url: string;
}

/** What to install, in order: the packages needed first */
export interface HostPackagesResolveResponse {
  items: HostPackagePlanItem[];
}

/*
 * A host's packages' updates: what the registry has newer of each package
 * it has, asked in one call. To check, its installed versions sent - each
 * answered the newest of its minor (a fix), of its major (fixes and
 * features) and a newer major, told apart; nothing signed. To install, the
 * very versions it takes sent - each answered with a short-lived grant to
 * read it: read by it without its access asked again, unless that version,
 * its package or the host's workspace is suspended, or the access ended,
 * since.
 */

/** Where, under Console's API, a host's packages' updates are asked */
export const HOST_PACKAGE_UPDATES_PATH = 'host/packages/updates';

/** What a host asks of its packages' updates */
export interface HostPackageUpdatesRequest {
  /**
   * check: what is newer of the versions it has; download: grants to read
   * the versions it installs
   */
  mode: 'check' | 'download';
  /** `@org/name` → its newest version installed (check), or the one it installs (download) */
  packages: Record<string, string>;
  /**
   * check: what it provides the packages as peers - a version peering on
   * more than it has is not offered, but told as held. Not sent (a host
   * before it): offered as before.
   */
  host?: HostProvides;
}

/** A version offered: what it needs of the registry's packages */
export interface HostPackageOffer {
  version: string;
  /** Registry packages it depends on: name → range */
  dependencies: Record<string, string>;
  /** What it needs of the host: npm package → range; checked again by the host */
  peerDependencies?: Record<string, string>;
}

/** A newer version the host cannot take: what it lacks of what it would need */
export interface HostPackageHeld {
  version: string;
  /** The peers the host does not satisfy: npm package → the range asked */
  needs: Record<string, string>;
}

/** What is newer of a package, or why it was not told */
export interface HostPackageUpdate {
  name: string;
  /** The version sent */
  version: string;
  /**
   * NOT_FOUND: not in the registry, or (download) no such version;
   * NO_ACCESS: the host's workspace may not use it; SUSPENDED (download):
   * the version is suspended
   */
  problem?: 'NOT_FOUND' | 'NO_ACCESS' | 'SUSPENDED';
  /** check: the newest of its minor, newer than the one sent (a fix) */
  patch?: HostPackageOffer;
  /** check: the newest of its major, newer than the one sent */
  minor?: HostPackageOffer;
  /**
   * check: the newest of its major newer than `minor` (or than the one
   * sent) that the host cannot take - peering on more than it provides:
   * told, waiting for the host's update
   */
  held?: HostPackageHeld;
  /** check: a newer major's newest - told, never installed without asking */
  major?: string;
  /** download: the version sent, its grant in its link; a few minutes good */
  download?: HostPackagePlanItem & {
    dependencies: Record<string, string>;
  };
}

/** Each package sent, answered */
export interface HostPackageUpdatesResponse {
  items: HostPackageUpdate[];
}

/*
 * What is newest of the ranges a host looks for: asked by those ranges,
 * not by the versions it has - each package answered with the newest
 * version of each of its ranges, a newer one no range takes told apart.
 */

/** Where, under Console's API, the newest versions of a host's ranges are asked */
export const HOST_PACKAGE_CHECK_PATH = 'registry/updates/check';

/** What a host asks: the newest version of each range it looks for */
export interface HostPackageCheckRequest {
  /** `@org/name` → the ranges asked for; '*' where none is given */
  packages: Record<string, string[]>;
  /** What it has installed: kept, to tell it of new versions; not weighed in the answer */
  installed?: Record<string, string[]>;
  /** What it provides the packages as peers */
  provides?: HostProvides;
}

/** The newest version out, newer than all told for its package */
export interface HostPackageNewer {
  version: string;
  /** What the host lacks for it: npm package → range; none: no range asks for it */
  needs?: Record<string, string>;
}

/**
 * NOT_FOUND: not in the registry; NO_ACCESS: the host's workspace may not
 * use it; BAD_RANGE: one of its ranges is not a semver range
 */
export type HostPackageCheckProblem = 'NOT_FOUND' | 'NO_ACCESS' | 'BAD_RANGE';

/** Each package asked, answered: with its versions, or with its problem */
export interface HostPackageCheckResponse {
  /** Each package without a problem: its versions, oldest first, each once; [] when none is taken */
  packages: Record<string, string[]>;
  /** The packages with a newer version out than those told */
  newer?: Record<string, HostPackageNewer>;
  /** The packages not answered, each with why */
  problems?: Record<string, HostPackageCheckProblem>;
}
