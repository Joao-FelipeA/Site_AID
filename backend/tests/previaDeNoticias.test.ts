import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lerFeed } from "../src/modules/noticiasExternas/leitor";
import { trechoDe } from "../src/modules/noticias/noticias.service";

const item = (dentro: string) =>
  lerFeed(`<rss><channel><item><title>T</title><link>https://exemplo.com/a</link>${dentro}</item></channel></rss>`)[0];

describe("previa das noticias", () => {
  it("acha a imagem no anexo, no media:content ou no texto; so https", () => {
    assert.equal(item('<enclosure url="https://x.com/a.jpg" type="image/jpeg"/>').imagem, "https://x.com/a.jpg");
    assert.equal(item('<media:content url="https://x.com/b.png" medium="image"/>').imagem, "https://x.com/b.png");
    assert.equal(
      item('<content:encoded><![CDATA[<img src="https://x.com/c.webp?w=1&amp;h=2">]]></content:encoded>').imagem,
      "https://x.com/c.webp?w=1&h=2",
    );
    assert.equal(item('<enclosure url="http://x.com/a.jpg" type="image/jpeg"/>').imagem, undefined);
    assert.equal(item('<enclosure url="https://x.com/a.mp3" type="audio/mpeg"/>').imagem, undefined);
    assert.equal(item('<description><![CDATA[<img src="javascript:alert(1)">]]></description>').imagem, undefined);
  });

  it("pula banners, logotipos e produtos de loja", () => {
    const r = item(
      '<content:encoded><![CDATA[<img src="https://s.com/wp-content/themes/t/ml.png"><img src="https://m.media-amazon.com/i.jpg"><img src="https://s.com/foto.jpg">]]></content:encoded>',
    );
    assert.equal(r.imagem, "https://s.com/foto.jpg");
  });

  it("trecho: uma linha so, cortado no fim de uma palavra", () => {
    assert.equal(trechoDe("  Um\n\ntexto   curto "), "Um texto curto");
    const longo = trechoDe("palavra ".repeat(100));
    assert.ok(longo.length <= 281 && longo.endsWith("palavra…"), longo.slice(-20));
  });
});
