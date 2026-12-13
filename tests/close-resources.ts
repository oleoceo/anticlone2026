export async function closeResources(
  actions: Array<() => Promise<unknown>>,
): Promise<void> {
  const failures: unknown[] = [];
  for (const close of actions) {
    try {
      await close();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, "Falha ao fechar recursos de teste.");
  }
}
