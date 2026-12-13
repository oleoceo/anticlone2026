import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  createProject,
  ProjectConflictError,
  updateProject,
} from "../apps/admin/projects.js";

test("T4 • edição exige somente nome, descrição e revisão válidos", async () => {
  const db = new Pool();
  const id = crypto.randomUUID();
  const revision = crypto.randomUUID();
  const valid = { name: "Projeto", description: "", revision };
  try {
    for (const input of [
      null,
      [],
      "texto",
      { name: valid.name, revision },
      { description: "", revision },
      { name: valid.name, description: "" },
      { ...valid, id },
      { ...valid, alertsPaused: "true" },
      { ...valid, alertsPaused: null },
      { ...valid, originalOrigin: "http://127.0.0.1:9999" },
      { ...valid, extra: true },
      { ...valid, ticket: "-1" },
      { ...valid, conversion: "100.01" },
      { ...valid, revision: 1 },
      { ...valid, revision: revision + " " },
      ...[null, 1, " ", "a\0b", "🌱".repeat(81)].map((name) => ({
        ...valid,
        name,
      })),
      ...[null, 1, "a\0b", "🌱".repeat(501)].map((description) => ({
        ...valid,
        description,
      })),
    ]) {
      await expect(updateProject(db, id, input)).rejects.toThrow(TypeError);
    }
    expect(await updateProject(db, "inválido", valid)).toBeNull();
  } finally {
    await db.end();
  }
});

test("T4 • apenas uma edição por revisão, com ID e origem estáveis e projetos isolados", async () => {
  if (!process.env.DATABASE_URL) throw Error("Defina DATABASE_URL");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const ids: string[] = [];
  const read = async (id: string) =>
    (
      await db.query(
        'SELECT id, name, description, revision, archived, alerts_paused AS "alertsPaused", ticket_cents AS "ticketCents", conversion_bps AS "conversionBps", original_origin AS "originalOrigin" FROM public.projects WHERE id = $1',
        [id],
      )
    ).rows[0];
  try {
    const data = { name: "Projeto", originalOrigin: "http://127.0.0.1:4567" };
    const first = await createProject(db, data);
    ids.push(first.id);
    const other = await createProject(db, data);
    ids.push(other.id);
    const { id, revision } = first;
    const input = {
      name: "🌱".repeat(80),
      description: "🌱".repeat(500),
      revision,
    };
    expect(await updateProject(db, crypto.randomUUID(), input)).toBeNull();
    await expect(updateProject(db, other.id, input)).rejects.toThrow(
      ProjectConflictError,
    );
    const edited = await updateProject(db, id, {
      ...input,
      name: " " + input.name,
      description: input.description + " ",
    });
    expect(edited).toMatchObject({
      ...data,
      id,
      name: input.name,
      description: input.description,
    });
    expect(edited!.revision).not.toBe(revision);
    const unchanged = await updateProject(db, id, {
      ...input,
      revision: edited!.revision,
    });
    expect(unchanged!.revision).not.toBe(edited!.revision);

    const results = await Promise.allSettled(
      ["A", "B"].map((name) =>
        updateProject(db, id, {
          name,
          description: " ",
          revision: unchanged!.revision,
        }),
      ),
    );
    const winner = results.find((result) => result.status === "fulfilled");
    const loser = results.find((result) => result.status === "rejected");
    expect(loser?.reason).toBeInstanceOf(ProjectConflictError);
    expect(winner?.value).toMatchObject({
      id,
      originalOrigin: data.originalOrigin,
      description: null,
      name: expect.stringMatching(/^[AB]$/),
    });
    expect(winner?.value?.revision).not.toBe(unchanged!.revision);
    expect(await read(id)).toEqual(winner?.value);
    expect(await read(other.id)).toEqual(other);
  } finally {
    try {
      await db.query("DELETE FROM public.projects WHERE id = ANY($1::uuid[])", [
        ids,
      ]);
    } finally {
      await db.end();
    }
  }
});
