import { afterEach, describe, expect, it, vi } from "vitest";
import { compactDecrypt, exportSPKI, generateKeyPair } from "jose";
import { tokenizationData, tokenizeCard } from "../src/app_platform/billing/utils/card-tokenize";

afterEach(() => vi.unstubAllGlobals());

describe("tokenizar la tarjeta en el navegador", () => {
  it("solo llama a tokens/cards (la llave de cifrado no tiene CORS) y manda la tarjeta cifrada", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RSA-OAEP-256", { extractable: true });
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        data: {
          id: "tok_1",
          brand: "MASTERCARD",
          last_four: "0297",
          exp_month: "02",
          exp_year: "30",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = tokenizationData({
      apiUrl: "https://gateway.test/v1",
      publicKey: "pub_test",
      tokenizationKey: await exportSPKI(publicKey),
      acceptanceToken: "acc",
      acceptanceLink: "https://gateway.test/terms",
      personalDataToken: "per",
      personalDataLink: "https://gateway.test/data",
    });

    const token = await tokenizeCard(data, {
      number: "2303 7799 5100 0297",
      cvc: "123",
      expMonth: "2",
      expYear: "30",
      cardHolder: " Ana Ruiz ",
    });

    expect(token).toMatchObject({ id: "tok_1", brand: "MASTERCARD", lastFour: "0297" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://gateway.test/v1/tokens/cards",
    ]);
    const body = String(fetchMock.mock.calls[0]![1]!.body);
    expect(body).not.toContain("2303779951000297");
    const { plaintext } = await compactDecrypt(
      (JSON.parse(body) as { payload: string }).payload,
      privateKey,
    );
    expect(JSON.parse(new TextDecoder().decode(plaintext))).toMatchObject({
      number: "2303779951000297",
      exp_month: "02",
      card_holder: "Ana Ruiz",
    });
  });

  it("rechaza datos incompletos o enlaces que no sean https", () => {
    const data = {
      apiUrl: "https://gateway.test/v1",
      publicKey: "pub_test",
      tokenizationKey: "k",
      acceptanceToken: "acc",
      acceptanceLink: "https://gateway.test/terms",
      personalDataToken: "per",
      personalDataLink: "https://gateway.test/data",
    };
    expect(() => tokenizationData({ ...data, publicKey: "" })).toThrow();
    expect(() => tokenizationData({ ...data, acceptanceLink: "javascript:alert(1)" })).toThrow();
  });
});
