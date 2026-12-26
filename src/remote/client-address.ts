import { isIP } from "node:net";

const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

/**
 * The address to rate limit. Each trusted proxy appends the address it saw, so the entry `hops` from the end was written
 * by our outermost proxy; everything before it came from the client and proves nothing.
 */
export function clientAddress(socketAddress: string | undefined, forwardedFor: string | undefined, hops: number): string {
  const forwarded = hops > 0 && forwardedFor ? forwardedFor.split(",").map((entry) => entry.trim()) : [];
  const candidate = forwarded.at(-hops);
  return networkOf(hops > 0 && candidate && isIP(candidate) ? candidate : (socketAddress ?? "unknown"));
}

/** One IPv6 customer holds a whole /64, so its addresses share a limit. */
function networkOf(address: string): string {
  const mapped = MAPPED_IPV4.exec(address)?.[1];
  if (mapped) return mapped;
  if (isIP(address) !== 6) return address;
  const [head = "", tail] = (address.split("%")[0] ?? "").toLowerCase().split("::");
  const groups = head === "" ? [] : head.split(":");
  if (tail !== undefined) {
    const after = tail === "" ? 0 : tail.split(":").length + (tail.includes(".") ? 1 : 0);
    while (groups.length + after < 8) groups.push("0");
  }
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
