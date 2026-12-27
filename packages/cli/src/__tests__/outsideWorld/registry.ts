/**
 * The npm registry, whose address is fixed in the tool's source, so no variable can point it at the
 * faked service. A test of code that reads it writes one line, with its own path to this file:
 *
 *     vi.mock('node-fetch', async (importOriginal) =>
 *       (await import('<path>/outsideWorld/registry')).redirected(await importOriginal())
 *     );
 *
 * and answers `world.service.route('GET', '/<package>', ...)`. Any other address that is not on this
 * machine is refused.
 */
import type nodeFetch from "node-fetch";

const REGISTRY_HOST = "registry.npmjs.org";
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

/** `node-fetch`, with the registry's address sent to the faked service. */
export function redirected<Module extends { default: typeof nodeFetch }>(module: Module): Module {
  const realFetch = module.default;

  const fetchOnThisMachine = async (
    address: Parameters<typeof nodeFetch>[0],
    options?: Parameters<typeof nodeFetch>[1],
  ) => {
    const url = new URL(String(address));
    if (LOOPBACK_HOSTS.includes(url.hostname)) return realFetch(address, options);
    if (url.hostname !== REGISTRY_HOST) {
      throw new Error(`outside world: ${url.href} is not on this machine`);
    }
    const service = new URL(process.env.SHERLO_API_URL!);
    return realFetch(`${service.origin}${url.pathname}${url.search}`, options);
  };

  return { ...module, default: Object.assign(fetchOnThisMachine, realFetch) };
}
