const { chromium } = require("playwright");

const URL = "https://www.movistararena.com.ar/show/949f1877-625b-479f-893a-1ae09da0f00f";
const TOKEN = process.env.TELEGRAM_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

async function notify(text) {
  if (!TOKEN || !CHAT_ID) {
    console.log("⚠️ Faltan los secrets TELEGRAM_TOKEN / TELEGRAM_CHAT_ID. No puedo avisar.");
    return;
  }
  const api = `https://api.telegram.org/bot${TOKEN}/sendMessage`;
  const res = await fetch(api, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text })
  });
  console.log("Telegram respondió:", res.status);
}

(async () => {
  // Prueba manual: si corrés el workflow a mano con "test", te manda un mensaje y listo.
  if (process.env.TEST === "true") {
    await notify("✅ Prueba: el monitor de Omar Courtz quedó funcionando. Te aviso si se liberan entradas.");
    console.log("Mensaje de prueba enviado.");
    return;
  }

  const browser = await chromium.launch();
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    locale: "es-AR"
  });
  const page = await context.newPage();

  let text = "";
  for (let intento = 1; intento <= 3; intento++) {
    try {
      await page.goto(URL, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(6000); // le damos tiempo a que cargue el JavaScript
      text = (await page.innerText("body")).toLowerCase();

      const esError =
        text.includes("se perdió la conexión") ||
        text.includes("se perdio la conexion") ||
        text.includes("reintentar") ||
        text.length < 60;

      if (esError && intento < 3) {
        console.log(`Intento ${intento}: la página volvió con error, reintento...`);
        await page.waitForTimeout(4000);
        await page.reload({ waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(6000);
        text = (await page.innerText("body")).toLowerCase();
      }
      break;
    } catch (e) {
      console.log(`Intento ${intento} falló: ${e.message}`);
      await page.waitForTimeout(3000);
    }
  }

  console.log("--- TEXTO QUE LEYÓ LA PÁGINA (primeros 1500 caracteres) ---");
  console.log(text.slice(0, 1500));
  console.log("--- FIN DEL TEXTO ---");

  const esError =
    text.includes("se perdió la conexión") ||
    text.includes("se perdio la conexion") ||
    text.includes("reintentar") ||
    text.length < 60;

  const agotado = text.includes("agotado");
  const compraVisible = /comprar|seleccion|elegir|precio|\$\s?\d/.test(text) && !agotado;

  if (esError) {
    console.log("ESTADO: no se pudo leer bien la página (error de conexión). No aviso para no dar una falsa alarma.");
  } else if (agotado) {
    console.log("ESTADO: sigue AGOTADO. Sin novedades.");
  } else if (compraVisible) {
    console.log("ESTADO: ¡posibles entradas disponibles! Enviando aviso.");
    await notify(
      "🎟️🔥 ¡OJO! Puede que se hayan LIBERADO entradas para Omar Courtz en el Movistar Arena.\n\n" +
      "Entrá YA antes de que se agoten:\n" + URL
    );
  } else {
    console.log("ESTADO: indeterminado (no vi 'agotado' ni un botón de compra claro). Hay que afinar la detección — revisá el texto de arriba.");
  }

  await browser.close();
})();
