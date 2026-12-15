import type { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createExecutionStore } from "../apps/lab/execution-store.js";

it("T5 • conexão recusada e rollback falho não expõem dados do banco", async () => {
  const failure = new TypeError("detalhe privado sintético");
  const release = vi.fn();
  const query = vi.fn().mockRejectedValue(new Error("falha interna"));
  const connect = vi
    .fn()
    .mockRejectedValueOnce(failure)
    .mockResolvedValue({ query, release });
  const save = createExecutionStore({ connect } as unknown as Pool, {
    projectId: "teste",
    installationId: "teste",
    original: "http://127.0.0.1:4330",
    copy: "http://127.0.0.1:4331",
  });
  const message = /^Falha ao persistir prova local\.$/;
  await expect(save(null)).rejects.toThrow(message);
  expect(query).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
  await expect(save(null)).rejects.toThrow(message);
  expect(query).toHaveBeenLastCalledWith("ROLLBACK");
  expect(release).toHaveBeenCalledExactlyOnceWith(true);

  release.mockClear();
  query
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(failure)
    .mockResolvedValueOnce({});
  await expect(save(null)).rejects.toThrow(/^Prova local indisponível\.$/);
  expect(query).toHaveBeenLastCalledWith("ROLLBACK");
  expect(release).toHaveBeenCalledExactlyOnceWith(false);
});
