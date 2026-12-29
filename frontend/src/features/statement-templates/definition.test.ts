import { expect, test } from "vite-plus/test";

import { toBody, toForm } from "./definition";

test("a template survives the form, its lists one to a line", () => {
  const body = toBody({
    ...toForm(),
    name: "Bank",
    recognise: " one.co.za \n\nOPENING ",
    opening_label: "OPENING",
    account_label: "Acc",
  });
  expect(body.definition.recognise).toEqual(["one.co.za", "OPENING"]);
  expect(body.definition.transfer_words).toEqual([]);
  expect(toBody(toForm({ id: 1, ...body }))).toEqual(body);
});
