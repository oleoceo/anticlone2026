// Resolve only installed production edges from the verified npm v3 lock.
export function expectedPackages(lock) {
  const packages = lock.packages;
  if (lock.lockfileVersion !== 3 || !packages?.[""]?.dependencies)
    throw Error("Lock incompatível.");
  const result = {};
  function visit(name, parents, optional = false) {
    if (!/^(?:@[a-z0-9_-][a-z0-9_.-]*\/)?[a-z0-9_-][a-z0-9_.-]*$/i.test(name))
      throw Error("Nome de pacote inválido.");
    for (let i = 0; i < parents.length; i++) {
      const path = parents[i] + "node_modules/" + name;
      if (!Object.hasOwn(packages, path)) continue;
      if (Object.hasOwn(result, path)) return;
      const pkg = packages[path];
      if (
        pkg.dev ||
        pkg.link ||
        typeof pkg.version !== "string" ||
        !pkg.version
      )
        throw Error("Pacote incompatível.");
      result[path] = pkg.version;
      const chain = [path + "/", ...parents.slice(i)];
      for (const dep of Object.keys({
        ...pkg.dependencies,
        ...pkg.optionalDependencies,
      }))
        visit(dep, chain, Object.hasOwn(pkg.optionalDependencies ?? {}, dep));
      for (const peer of Object.keys(pkg.peerDependencies ?? {}))
        visit(
          peer,
          parents.slice(i),
          pkg.peerDependenciesMeta?.[peer]?.optional === true,
        );
      return;
    }
    if (!optional) throw Error("Dependência obrigatória ausente.");
  }
  for (const root of ["fastify", "pg"]) {
    if (!Object.hasOwn(packages[""].dependencies, root))
      throw Error("Raiz ausente.");
    visit(root, [""]);
  }
  return result;
}
