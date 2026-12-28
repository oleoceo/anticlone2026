// Docker can split a port or readiness message across stdout frames.
export async function serviceLine(stream, timeout = 15000) {
  const timer = setTimeout(
    () => stream.destroy(Error("Prazo de prontidão excedido.")),
    timeout,
  );
  try {
    stream.setEncoding("utf8");
    let text = "";
    for await (const chunk of stream.iterator({ destroyOnReturn: false })) {
      text += chunk;
      const end = text.indexOf("\n");
      if (end >= 0) return text.slice(0, end).trim();
      if (text.length > 1024) break;
    }
    throw Error("Prontidão incompleta.");
  } finally {
    clearTimeout(timer);
  }
}
