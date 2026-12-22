const { chromium } = require("playwright-core");
const { JsonRpcProvider, Contract, parseEther } = require("ethers");
const assert = require("node:assert/strict");
const { address, abi } = require("../web/deployment.json");

(async () => {
  const provider = new JsonRpcProvider("http://127.0.0.1:8545");
  const fund = new Contract(address, abi, provider);
  const snapshot = await provider.send("evm_snapshot", []);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1340, height: 980 },
  });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  const ready = async (sel = "h1") =>
    page.waitForSelector("body:not(.busy) " + sel);
  const click = async (s, sel) => {
    await page.click(s);
    await ready(sel);
  };
  const role = async (index) => {
    await page.selectOption("#role", { index });
    await ready();
  };
  const act = (a) => click("[data-action=" + a + "]");
  const settle = async () => {
    await click("#skip");
    await click("dialog .primary");
    await act("settle");
  };
  const capture = async (name) => {
    await page.evaluate(() => (document.querySelector("output").hidden = true));
    await page.evaluate(() =>
      Promise.all(Array.from(document.images, (i) => i.decode())),
    );
    await page.screenshot({
      path: "verification/" + name + ".png",
      fullPage: true,
    });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  };
  const count = async (n) =>
    assert.equal(await page.locator(".tile").count(), n);
  try {
    await page.goto("http://127.0.0.1:3000/");
    await ready(".tile");
    if (process.env.CREATE_ONLY === "1") {
      await role(3);
    } else {
      const initial = await provider.getBalance(address);
      await capture("desktop");
      let start = await provider.send("evm_snapshot", []);
      await click(".tile[href='#project/7']", ".controls");
      await capture("usdc");
      await act("max");
      await act("pledge");
      assert.match(await page.innerText(".controls"), /確認贊助 350 USDC/);
      await act("pledge");
      assert.equal((await fund.project(7)).raised, 1000000000n);
      await settle();
      assert.equal((await fund.financing(7)).status, 4n);
      await act("refund");
      assert.match(await page.innerText("#balance"), /10017.5 Mock/);
      console.log(
        "PASS USDC approval, 350 pledge and 367.5 payout including compensation",
      );
      // The preceding missed-delivery scenario advances 30 days and expires all funding.
      assert(await provider.send("evm_revert", [start]));
      start = await provider.send("evm_snapshot", []);
      await click("#govern", "#rateInput");
      await page.fill("#rateInput", "7.25");
      await click("#rateForm button", ".signer");
      await role(4);
      await click("#signPolicy");
      await role(5);
      await click("#signPolicy");
      await capture("safe");
      await click("#queuePolicy");
      await click("#executePolicy");
      await click("dialog .primary");
      await click("#executePolicy");
      assert.equal(await fund.bondBps(), 725n);
      assert.equal((await fund.financing(7)).rate, 500n);
      console.log(
        "PASS two Safe approvals, queue, wait, apply new rate to future projects",
      );
      for (const action of ["pause", "resume"]) {
        await click("#govern", "#rateInput");
        await click('a[href^="#govern/' + action + '/"]', ".signer");
        await role(4);
        await click("#signPolicy");
        await role(5);
        await click("#signPolicy");
        await click("#queuePolicy");
        await click("#executePolicy");
        await click("dialog .primary");
        await click("#executePolicy");
        assert.equal(await fund.fundingPaused(), action === "pause");
        assert.equal(await page.isDisabled("#new"), action === "pause");
        await click("#list", ".tile");
        await click(".tile[href='#project/1']", ".controls");
        assert.equal(
          await page.locator('[data-action="pledge"]').count(),
          action === "pause" ? 0 : 1,
        );
      }
      console.log("PASS pause and resume launch and pledge controls");
      assert(await provider.send("evm_revert", [start]));
      await page.goto("http://127.0.0.1:3000/");
      await ready(".tile");
      await role(0);
      for (const width of [320, 768, 1024, 1340]) {
        await page.setViewportSize({ width, height: 980 });
        assert(
          await page.evaluate(() => document.body.scrollWidth <= innerWidth),
          "overflow at " + width,
        );
      }
      await count(7);
      await click("#next");
      assert.match(await page.innerText(".pitch"), /潮間帶/);
      await click("#prev");
      await page.fill("#query", "錄音");
      await count(1);
      await click("[data-cat='2']");
      await count(0);
      await click("#clear");
      await click("[data-cat='2']");
      await count(2);
      await click("[data-cat='-1']");
      await page.selectOption("#phase", "2");
      await count(1);
      await page.selectOption("#phase", "-1");
      await page.setViewportSize({ width: 390, height: 844 });
      await capture("phone");
      await click("#backed", ".blank");
      await role(2);
      await click("#tasks");
      assert.equal(await page.locator(".workRow").count(), 1);
      await click(".workRow", ".controls");
      assert.match(await page.innerText("h1"), /星空/);
      await click("#list", ".tile");
      await page.setViewportSize({ width: 1340, height: 980 });
      await role(0);
      await click(".see", ".controls");
      await capture("project");
      console.log(
        "PASS search, filters, carousel, account-specific pending vote, mobile navigation",
      );
      await act("max");
      await act("pledge");
      await role(1);
      await click("#studio", ".workRow");
      await capture("studio");
      await click("#tasks");
      await click('a[href="#project/1"]', "#proof");
      await page.fill("#proof", "試錄完成");
      const file = Buffer.concat([
        Buffer.from("%PDF-1.4\n"),
        Buffer.alloc(300000, 32),
        Buffer.from("%%EOF"),
      ]);
      await page.setInputFiles("#attachment", {
        name: "test.pdf",
        mimeType: "application/pdf",
        buffer: file,
      });
      await act("submit");
      const path = await page.getAttribute(".proofLink", "href");
      const response = await page.request.get(new URL(path, page.url()).href);
      assert.equal(response.status(), 200);
      assert.deepEqual(await response.body(), file);
      assert.match((await fund.project(1)).evidence, /ipfs:\/\/b[a-z2-7]+$/);
      console.log("PASS local UnixFS evidence CID, multi-block PDF round trip");
      await role(2);
      await act("yes");
      await role(3);
      await act("yes");
      await settle();
      await role(1);
      await click("#studio", ".workRow");
      assert.match(await page.innerText(".metrics"), /可提領\s*2 ETH/);
      await click('a[href="#project/1"]', "[data-action=withdraw]");
      await act("withdraw");
      await settle();
      await role(0);
      await click("#backed", ".workRow");
      assert.match(await page.innerText(".metrics"), /可退款\s*2.8 ETH/);
      await click(".workRow", "[data-action=refund]");
      for (const i of [0, 2, 3]) {
        await role(i);
        await act("refund");
      }
      await act("tab1");
      assert.match(await page.innerText("#details"), /核准撥款/);
      const p = await fund.project(1);
      assert.equal(p.released, parseEther("2"));
      assert.equal(p.refunded, parseEther("8"));
      assert.equal(
        await provider.getBalance(address),
        initial - parseEther("6.5"),
      );
      console.log(
        "PASS pledge, submit, weighted vote, approval, withdraw 2 ETH, timeout, refund 8 ETH, ledger and cross-project balance",
      );
    }
    await click("#new");
    await page.fill("[name=summary]", "獨立團隊與在地創作");
    await page.selectOption("[name=category]", "3");
    await page.setInputFiles("[name=cover]", "verification/phone.png");
    for (const [i, v] of ["測試", "2", "規劃", "製作", "交付"].entries())
      await page.fill("input[name='" + i + "']", v);
    await click("dialog .primary");
    await click("dialog .primary", ".controls");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.equal(await page.innerText("h1"), "測試");
    assert.equal((await fund.financing(8)).bond, 100000n);
    assert.equal((await fund.profiles(8)).category, 3n);
    await page.reload();
    await ready(".picture");
    await role(3);
    assert.equal(
      await page.evaluate(
        () => document.querySelector(".picture").naturalWidth,
      ),
      390,
    );
    await settle();
    await act("claimBond");
    assert.equal((await fund.financing(8)).status, 3n);
    console.log("PASS return USDC bond on funding timeout");
    await click("#list", ".tile");
    await page.fill("#query", "獨立團隊");
    await count(1);
    assert.equal(errors.length, 0, errors.join("; "));
    console.log(
      "PASS create V4 USDC with 5% deposit, upload cover, reload and search by summary",
    );
  } catch (e) {
    console.log((await page.innerText("body")).slice(-850));
    throw e;
  } finally {
    await browser.close();
    assert(await provider.send("evm_revert", [snapshot]));
    console.log("Reset demo snapshot");
  }
})();
