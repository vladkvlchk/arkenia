import { expect } from "chai";
import { ethers } from "hardhat";
import { CampaignV4, CampaignV4Factory, MockSmartWallet, MockUSDC } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { anyValue } from "@nomicfoundation/hardhat-chai-matchers/withArgs";

const u = (n: number | string) => ethers.parseUnits(n.toString(), 6);

const ORDER_TYPES = {
  Order: [
    { name: "maker", type: "address" },
    { name: "isSell", type: "bool" },
    { name: "cohortId", type: "uint256" },
    { name: "shareAmount", type: "uint256" },
    { name: "usdcAmount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "accRay", type: "uint256" },
  ],
};

describe("CampaignV4", () => {
  let usdc: MockUSDC;
  let factory: CampaignV4Factory;
  let campaign: CampaignV4;
  let chainId: bigint;

  let owner: HardhatEthersSigner;
  let creator: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let tom: HardhatEthersSigner;
  let richard: HardhatEthersSigner;
  let carol: HardhatEthersSigner;

  beforeEach(async () => {
    [owner, creator, alice, bob, tom, richard, carol] = await ethers.getSigners();
    chainId = (await ethers.provider.getNetwork()).chainId;

    usdc = (await (await ethers.getContractFactory("MockUSDC")).deploy()) as unknown as MockUSDC;
    const impl = await (await ethers.getContractFactory("CampaignV4")).deploy();
    factory = (await (await ethers.getContractFactory("CampaignV4Factory")).deploy(
      await impl.getAddress()
    )) as unknown as CampaignV4Factory;
    await factory.setToken(await usdc.getAddress(), true);
    await factory.connect(creator).createCampaign(await usdc.getAddress());
    const list = await factory.getCampaigns();
    campaign = (await ethers.getContractAt("CampaignV4", list[0])) as unknown as CampaignV4;

    for (const who of [creator, alice, bob, tom, richard, carol]) {
      await usdc.connect(owner).transfer(who.address, u(5000));
      await usdc.connect(who).approve(await campaign.getAddress(), ethers.MaxUint256);
    }
  });

  const signOrder = async (maker: HardhatEthersSigner, order: any, name = "CampaignV4") => {
    const domain = {
      name,
      version: "1",
      chainId,
      verifyingContract: await campaign.getAddress(),
    };
    return maker.signTypedData(domain, ORDER_TYPES, order);
  };

  /** What a share of the cohort has been paid so far. An order is good only for the value it was signed with. */
  const accRay = async (cohort: number) => (await campaign.cohortAccRay(cohort)) + (await campaign.globalAccRay());

  /** USDC the contract holds must always equal what it owes: the pool plus the reward reserve. */
  const expectSolvent = async () => {
    const held = await usdc.balanceOf(await campaign.getAddress());
    expect(held).to.equal((await campaign.poolTotal()) + (await campaign.rewardReserves()));
  };

  const FAR = BigInt(2_000_000_000);

  const usdcOf = async (who: HardhatEthersSigner, cohorts: number[]) =>
    (await campaign.refundableOf(who.address)) + (await campaign.pendingRewardOf(who.address, cohorts));

  // ───────────────────────── whiteboard scenario ─────────────────────────

  it("reproduces every number on the Akrenia board", async () => {
    const C = [1, 2];
    for (const who of [alice, bob, tom, richard]) await campaign.connect(who).deposit(u(100));
    await campaign.connect(creator).withdraw(u(300));
    for (const who of [alice, bob, tom, richard]) {
      expect(await campaign.cohortSharesOf(who.address, 1)).to.equal(u(75));
      expect(await campaign.refundableOf(who.address)).to.equal(u(25));
    }
    await campaign.connect(alice).refund(u(25));
    await campaign.connect(bob).deposit(u(275));
    expect(await campaign.poolTotal()).to.equal(u(350));

    await campaign.connect(creator).withdraw(u(175));
    expect(await campaign.cohortSharesOf(bob.address, 2)).to.equal(u(150));
    expect(await campaign.refundableOf(bob.address)).to.equal(u(150));
    for (const who of [tom, richard]) {
      expect(await campaign.cohortSharesOf(who.address, 2)).to.equal(u("12.5"));
      expect(await campaign.refundableOf(who.address)).to.equal(u("12.5"));
    }
    expect(await campaign.totalShares()).to.equal(u(475));

    await campaign.connect(creator).returnFundsToAll(u(950));
    expect(await usdcOf(alice, C)).to.equal(u(150));
    expect(await usdcOf(bob, C)).to.equal(u(600));
    expect(await usdcOf(tom, C)).to.equal(u("187.5"));

    await campaign.connect(creator).returnFunds(u(300), 1);
    expect(await usdcOf(alice, C)).to.equal(u(225));
    expect(await usdcOf(bob, C)).to.equal(u(675));
    expect(await usdcOf(tom, C)).to.equal(u("262.5"));
    expect(await usdcOf(richard, C)).to.equal(u("262.5"));
  });

  it("un-withdrawn funds are never frozen after partial withdrawal", async () => {
    await campaign.connect(alice).deposit(u(1000));
    await campaign.connect(creator).withdraw(u(100));
    expect(await campaign.refundableOf(alice.address)).to.equal(u(900));
    await campaign.connect(alice).refund(u(900));
    expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(100));
  });

  // ───────────────────────── premarket ─────────────────────────

  describe("premarket", () => {
    beforeEach(async () => {
      // alice & bob each end up with 50 C1 shares + 50 refundable
      await campaign.connect(alice).deposit(u(100));
      await campaign.connect(bob).deposit(u(100));
      await campaign.connect(creator).withdraw(u(100)); // f = 0.5 -> C1 total 100
      // a maker who still holds a pool balance must be settled through the order's cohort
      // (the site does this before it asks the wallet to sign an order)
      await campaign.settleTo(alice.address, 1);
      await campaign.settleTo(bob.address, 1);
    });

    it("fills a signed SELL order (partial fills + overfill guard)", async () => {
      const order = {
        maker: alice.address,
        isSell: true,
        cohortId: 1n,
        shareAmount: u(20),
        usdcAmount: u(30), // 1.5 USDC / share
        nonce: 1n,
        deadline: BigInt(2_000_000_000),
        accRay: 0n,
      };
      const sig = await signOrder(alice, order);

      const aliceUsdcBefore = await usdc.balanceOf(alice.address);
      const bobUsdcBefore = await usdc.balanceOf(bob.address);

      await campaign.connect(bob).fillOrder(order, sig, u(10)); // half
      await campaign.connect(bob).fillOrder(order, sig, u(10)); // rest

      expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(30)); // 50 - 20
      expect(await campaign.cohortSharesOf(bob.address, 1)).to.equal(u(70));   // 50 + 20
      expect((await usdc.balanceOf(alice.address)) - aliceUsdcBefore).to.equal(u(30));
      expect(bobUsdcBefore - (await usdc.balanceOf(bob.address))).to.equal(u(30));

      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.be.revertedWithCustomError(
        campaign,
        "Overfill"
      );
    });

    it("fills a signed BUY order", async () => {
      const order = {
        maker: bob.address,
        isSell: false, // bob buys shares with USDC
        cohortId: 1n,
        shareAmount: u(10),
        usdcAmount: u(20),
        nonce: 7n,
        deadline: BigInt(2_000_000_000),
        accRay: 0n,
      };
      const sig = await signOrder(bob, order);

      const aliceBefore = await usdc.balanceOf(alice.address);
      await campaign.connect(alice).fillOrder(order, sig, u(10)); // alice sells into bob's buy
      expect(await campaign.cohortSharesOf(bob.address, 1)).to.equal(u(60));
      expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(40));
      expect((await usdc.balanceOf(alice.address)) - aliceBefore).to.equal(u(20));
    });

    it("rejects cancelled, expired, and badly-signed orders", async () => {
      const base = {
        maker: alice.address,
        isSell: true,
        cohortId: 1n,
        shareAmount: u(10),
        usdcAmount: u(10),
        nonce: 3n,
        deadline: BigInt(2_000_000_000),
        accRay: 0n,
      };
      const sig = await signOrder(alice, base);

      // cancelled
      await campaign.connect(alice).cancelOrder(base);
      await expect(campaign.connect(bob).fillOrder(base, sig, u(1))).to.be.revertedWithCustomError(
        campaign,
        "OrderInactive"
      );

      // expired
      const expired = { ...base, nonce: 4n, deadline: 1n };
      const sig2 = await signOrder(alice, expired);
      await expect(campaign.connect(bob).fillOrder(expired, sig2, u(1))).to.be.revertedWithCustomError(
        campaign,
        "OrderExpired"
      );

      // wrong signer
      const order3 = { ...base, nonce: 5n };
      const badSig = await signOrder(bob, order3); // bob signs alice's order
      await expect(campaign.connect(bob).fillOrder(order3, badSig, u(1))).to.be.revertedWithCustomError(
        campaign,
        "BadSignature"
      );
    });

    it("transfer preserves the seller's accrued reward; buyer earns only future", async () => {
      // reset to clean 2-holder cohort
      await campaign.connect(creator).returnFunds(u(100), 1); // 1 USDC / share -> alice 50, bob 50 owed
      expect(await campaign.pendingRewardOf(alice.address, [1])).to.equal(u(50));

      // alice sells all her 50 shares to carol
      await campaign.connect(alice).transferShares(1, carol.address, u(50));

      // alice keeps her already-accrued 50 (now realised), carol starts fresh
      expect(await campaign.pendingRewardOf(alice.address, [1])).to.equal(u(50));
      expect(await campaign.pendingRewardOf(carol.address, [1])).to.equal(0);

      // next distribution goes to current holders (bob 50, carol 50)
      await campaign.connect(creator).returnFunds(u(100), 1);
      expect(await campaign.pendingRewardOf(carol.address, [1])).to.equal(u(50));
      expect(await campaign.pendingRewardOf(bob.address, [1])).to.equal(u(100));
      expect(await campaign.pendingRewardOf(alice.address, [1])).to.equal(u(50)); // unchanged

      // everyone can actually claim; totals reconcile to 200 distributed
      const before = async (w: HardhatEthersSigner) => usdc.balanceOf(w.address);
      const a0 = await before(alice), b0 = await before(bob), c0 = await before(carol);
      await campaign.connect(alice).claim([1]);
      await campaign.connect(bob).claim([1]);
      await campaign.connect(carol).claim([1]);
      const paid =
        ((await before(alice)) - a0) + ((await before(bob)) - b0) + ((await before(carol)) - c0);
      expect(paid).to.equal(u(200));
      expect(await campaign.rewardReserves()).to.equal(0);
    });

    it("rejects self-fill", async () => {
      const order = {
        maker: alice.address, isSell: true, cohortId: 1n,
        shareAmount: u(10), usdcAmount: u(10), nonce: 9n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(alice, order);
      await expect(campaign.connect(alice).fillOrder(order, sig, u(1))).to.be.revertedWithCustomError(
        campaign, "SelfFill"
      );
    });

    it("keeps a resting order fillable after a new withdrawal (#63)", async () => {
      const order = {
        maker: alice.address, isSell: true, cohortId: 1n,
        shareAmount: u(10), usdcAmount: u(10), nonce: 9n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(alice, order);

      // a new cohort is born while alice's ask rests; she does not touch the contract again
      await campaign.connect(carol).deposit(u(100)); // pool: alice 50, bob 50, carol 100
      await campaign.connect(creator).withdraw(u(50)); // cohort 2, f = 0.25

      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.emit(campaign, "OrderFilled");

      // the fill settled both sides through cohort 1 only; cohort 2 stays lazy for both
      expect(await campaign.settledUpTo(alice.address)).to.equal(1);
      expect(await campaign.settledUpTo(bob.address)).to.equal(1);
      expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(49));
      expect(await campaign.cohortSharesOf(bob.address, 1)).to.equal(u(51));
      // and nothing about cohort 2 or the pool changed for either of them
      for (const who of [alice, bob]) {
        expect(await campaign.cohortSharesOf(who.address, 2)).to.equal(u("12.5"));
        expect(await campaign.refundableOf(who.address)).to.equal(u("37.5"));
      }
      await expectSolvent();
    });

    it("refuses an order whose maker holds a pool balance and is behind its cohort", async () => {
      await campaign.connect(carol).deposit(u(100));
      await campaign.connect(creator).withdraw(u(50)); // cohort 2; alice is settled through 1 only

      // alice's cohort-2 shares are still lazy, so a fill would make bob pay to settle them
      const order = {
        maker: alice.address, isSell: true, cohortId: 2n,
        shareAmount: u(5), usdcAmount: u(5), nonce: 1n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(alice, order);
      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.be.revertedWithCustomError(
        campaign, "MakerNotSettled"
      );

      // anyone may settle her through the order's cohort; then the order fills
      await campaign.connect(bob).settleTo(alice.address, 2);
      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.emit(campaign, "OrderFilled");
      expect(await campaign.cohortSharesOf(alice.address, 2)).to.equal(u("11.5"));
    });

    it("fills a bid from a wallet that never deposited (#62)", async () => {
      await campaign.connect(tom).deposit(u(100));
      await campaign.connect(creator).withdraw(u(50)); // cohort 2

      // carol never deposited: she holds no pool balance and was never settled
      expect(await campaign.settledUpTo(carol.address)).to.equal(0);
      const bid = {
        maker: carol.address, isSell: false, cohortId: 1n,
        shareAmount: u(10), usdcAmount: u(15), nonce: 1n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(carol, bid);

      const aliceBefore = await usdc.balanceOf(alice.address);
      await expect(campaign.connect(alice).fillOrder(bid, sig, u(10))).to.emit(campaign, "OrderFilled");

      expect(await campaign.cohortSharesOf(carol.address, 1)).to.equal(u(10));
      expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(40));
      expect((await usdc.balanceOf(alice.address)) - aliceBefore).to.equal(u(15));
      // an empty pool balance settles in one step, straight to the newest cohort
      expect(await campaign.settledUpTo(carol.address)).to.equal(2);
    });

    it("never makes the taker pay for the maker's later cohorts", async () => {
      const order = {
        maker: alice.address, isSell: true, cohortId: 1n,
        shareAmount: u(20), usdcAmount: u(20), nonce: 2n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(alice, order);

      const first = await (await campaign.connect(bob).fillOrder(order, sig, u(10))).wait();

      // 20 more cohorts are born while alice keeps a pool balance and stays settled through 1
      await campaign.connect(tom).deposit(u(1000));
      for (let i = 0; i < 20; i++) await campaign.connect(creator).withdraw(u(10));
      expect(await campaign.currentCohort()).to.equal(21);

      const second = await (await campaign.connect(bob).fillOrder(order, sig, u(10))).wait();

      // settling alice through cohort 21 would cost ~50k gas per cohort; the fill does none of it
      expect(await campaign.settledUpTo(alice.address)).to.equal(1);
      expect(second!.gasUsed).to.be.lessThan(first!.gasUsed + 10_000n);
      await expectSolvent();
    });

    it("moves shares without settling later cohorts, and settling them later changes nothing", async () => {
      await campaign.connect(carol).deposit(u(100));
      await campaign.connect(creator).withdraw(u(50)); // cohort 2, f = 0.25

      await campaign.connect(alice).transferShares(1, carol.address, u(10));

      expect(await campaign.settledUpTo(alice.address)).to.equal(1);
      expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(40));
      expect(await campaign.cohortSharesOf(alice.address, 2)).to.equal(u("12.5"));
      expect(await campaign.refundableOf(alice.address)).to.equal(u("37.5"));
      expect(await campaign.cohortSharesOf(carol.address, 1)).to.equal(u(10));
      expect(await campaign.cohortSharesOf(carol.address, 2)).to.equal(u(25));

      // a later full settle materialises cohort 2 and gives exactly the same numbers
      await campaign.settleTo(alice.address, 2);
      expect(await campaign.settledUpTo(alice.address)).to.equal(2);
      expect(await campaign.cohortSharesOf(alice.address, 2)).to.equal(u("12.5"));
      expect(await campaign.refundableOf(alice.address)).to.equal(u("37.5"));
      await expectSolvent();
    });

    it("refuses an order signed for the V3 domain name", async () => {
      const order = {
        maker: alice.address, isSell: true, cohortId: 1n,
        shareAmount: u(10), usdcAmount: u(10), nonce: 1n, deadline: FAR, accRay: 0n,
      };
      const sig = await signOrder(alice, order, "CampaignV3");
      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.be.revertedWithCustomError(
        campaign, "BadSignature"
      );
    });

    /**
     * A payout takes its money out of what a share is worth. A bid from before it would pay for that money once more:
     * whoever fills the bid keeps the payout and gets the old price, and the bidder gets shares that are worth less.
     */
    describe("after a payout", () => {
      // alice and bob hold 50 shares of cohort 1 each; carol bids 1.5 USDC for each of 40
      const bid = async (change: object = {}) => {
        const order = {
          maker: carol.address, isSell: false, cohortId: 1n,
          shareAmount: u(40), usdcAmount: u(60), nonce: 1n, deadline: FAR, accRay: await accRay(1), ...change,
        };
        return { order, sig: await signOrder(carol, order) };
      };

      it("refuses an older bid, and nobody loses anything", async () => {
        const { order, sig } = await bid();
        await campaign.connect(creator).returnFunds(u(100), 1); // 1 USDC per share
        const [aliceBefore, carolBefore] = [await usdc.balanceOf(alice.address), await usdc.balanceOf(carol.address)];

        await expect(campaign.connect(alice).fillOrder(order, sig, u(40))).to.be.revertedWithCustomError(
          campaign, "StaleOrder"
        );
        await campaign.connect(alice).claim([1]);

        expect(await campaign.cohortSharesOf(alice.address, 1)).to.equal(u(50));
        expect((await usdc.balanceOf(alice.address)) - aliceBefore).to.equal(u(50));
        expect(await usdc.balanceOf(carol.address)).to.equal(carolBefore);
        await expectSolvent();
      });

      it("refuses the rest of a bid that was filled in part before it", async () => {
        const { order, sig } = await bid();
        await campaign.connect(alice).fillOrder(order, sig, u(10));
        await campaign.connect(creator).returnFunds(u(100), 1);

        await expect(campaign.connect(alice).fillOrder(order, sig, u(30))).to.be.revertedWithCustomError(
          campaign, "StaleOrder"
        );
        expect(await campaign.cohortSharesOf(carol.address, 1)).to.equal(u(10));
      });

      it("refuses an older ask: its buyer would pay for a profit that the seller has kept", async () => {
        const ask = {
          maker: alice.address, isSell: true, cohortId: 1n,
          shareAmount: u(10), usdcAmount: u(20), nonce: 1n, deadline: FAR, accRay: 0n,
        };
        const sig = await signOrder(alice, ask);
        await campaign.connect(creator).returnFunds(u(100), 1);

        await expect(campaign.connect(bob).fillOrder(ask, sig, u(10))).to.be.revertedWithCustomError(
          campaign, "StaleOrder"
        );
      });

      it("counts a payout to all cohorts, down to the smallest one", async () => {
        const { order, sig } = await bid();
        await campaign.connect(creator).returnFundsToAll(1); // 0.000001 USDC

        await expect(campaign.connect(alice).fillOrder(order, sig, u(10))).to.be.revertedWithCustomError(
          campaign, "StaleOrder"
        );
      });

      it("fills an order that was signed after it", async () => {
        await campaign.connect(creator).returnFunds(u(100), 1);
        await campaign.connect(creator).returnFundsToAll(u(10));
        const { order, sig } = await bid();

        await expect(campaign.connect(alice).fillOrder(order, sig, u(40))).to.emit(campaign, "OrderFilled");
      });

      it("leaves the orders of other cohorts alone", async () => {
        await campaign.connect(creator).withdraw(u(50)); // cohort 2
        const { order, sig } = await bid();
        await campaign.connect(creator).returnFunds(u(100), 2);

        await expect(campaign.connect(alice).fillOrder(order, sig, u(40))).to.emit(campaign, "OrderFilled");
      });

      it("does not take a newer counter than the one that was signed", async () => {
        const { order, sig } = await bid();
        await campaign.connect(creator).returnFunds(u(100), 1);

        await expect(
          campaign.connect(alice).fillOrder({ ...order, accRay: await accRay(1) }, sig, u(40))
        ).to.be.revertedWithCustomError(campaign, "BadSignature");
      });

      it("never fills an order that was signed for a payout still to come", async () => {
        const { order, sig } = await bid({ accRay: (await accRay(1)) + 1n });

        await expect(campaign.connect(alice).fillOrder(order, sig, u(40))).to.be.revertedWithCustomError(
          campaign, "StaleOrder"
        );
      });
    });

    /** A Safe or a Coinbase Smart Wallet has no key. It says itself which signatures it accepts (EIP-1271). */
    describe("with a contract wallet", () => {
      let wallet: MockSmartWallet;
      const MAGIC = "0x1626ba7e";
      const ZEROS = "00".repeat(28);

      /** Carol owns the wallet. It has 50 C1 shares, like alice and bob, and USDC that the campaign may take. */
      beforeEach(async () => {
        wallet = (await (await ethers.getContractFactory("MockSmartWallet")).deploy(
          carol.address
        )) as unknown as MockSmartWallet;
        await usdc.connect(carol).transfer(await wallet.getAddress(), u(1000));
        await act(usdc, "approve", await campaign.getAddress(), ethers.MaxUint256);
        await campaign.connect(alice).transferShares(1, await wallet.getAddress(), u(50));
      });

      const act = async (target: any, name: string, ...args: unknown[]) =>
        wallet.connect(carol).execute(await target.getAddress(), target.interface.encodeFunctionData(name, args));

      const order = async (over: object = {}) => ({
        maker: await wallet.getAddress(),
        isSell: true,
        cohortId: 1n,
        shareAmount: u(20),
        usdcAmount: u(30),
        nonce: 1n,
        deadline: FAR,
        accRay: 0n,
        ...over,
      });
      /** What the wallet software hands over: which owner it is, and the signature of that owner. */
      const wrapped = (signature: string) => ethers.concat([ethers.zeroPadValue("0x01", 32), signature]);

      it("fills its ask, in parts", async () => {
        const ask = await order();
        const sig = wrapped(await signOrder(carol, ask));
        const at = await wallet.getAddress();
        const before = await usdc.balanceOf(at);

        await campaign.connect(bob).fillOrder(ask, sig, u(5));
        await campaign.connect(bob).fillOrder(ask, sig, u(15));

        expect(await campaign.cohortSharesOf(at, 1)).to.equal(u(30));
        expect(await campaign.cohortSharesOf(bob.address, 1)).to.equal(u(70));
        expect((await usdc.balanceOf(at)) - before).to.equal(u(30));
        await expect(campaign.connect(bob).fillOrder(ask, sig, 1n)).to.be.revertedWithCustomError(campaign, "Overfill");
        await expectSolvent();
      });

      it("fills its bid", async () => {
        const bid = await order({ isSell: false });
        const sig = wrapped(await signOrder(carol, bid));
        const at = await wallet.getAddress();
        const before = await usdc.balanceOf(bob.address);

        await campaign.connect(bob).fillOrder(bid, sig, u(20));

        expect(await campaign.cohortSharesOf(at, 1)).to.equal(u(70));
        expect((await usdc.balanceOf(bob.address)) - before).to.equal(u(30));
      });

      it("lets it cancel, and ends its orders with a payout, like anybody else's", async () => {
        const ask = await order();
        const sig = wrapped(await signOrder(carol, ask));
        await campaign.connect(creator).returnFunds(u(10), 1);
        await expect(campaign.connect(bob).fillOrder(ask, sig, u(1))).to.be.revertedWithCustomError(campaign, "StaleOrder");

        const next = await order({ accRay: await accRay(1) });
        const sig2 = wrapped(await signOrder(carol, next));
        await act(campaign, "cancelOrder", next);
        await expect(campaign.connect(bob).fillOrder(next, sig2, u(1))).to.be.revertedWithCustomError(campaign, "OrderInactive");
      });

      it("refuses what the wallet does not accept", async () => {
        const ask = await order();
        const refused = (sig: string, o: object = ask) =>
          expect(campaign.connect(bob).fillOrder(o as never, sig, u(1))).to.be.revertedWithCustomError(campaign, "BadSignature");

        await refused(wrapped(await signOrder(bob, ask))); // somebody else has signed
        await refused(await signOrder(carol, ask)); // the owner has, but not for the wallet
        await refused("0x");
        await refused(wrapped(await signOrder(carol, ask)), { ...ask, usdcAmount: u(1) }); // another price
      });

      // Only the exact word means yes. The first one is what a fallback that echoes its input would say.
      for (const [name, answer] of [
        ["its own question", ethers.concat([MAGIC, "0x" + "ab".repeat(96)])],
        ["nothing", "0x"],
        ["the word, cut short", MAGIC],
        ["31 bytes of it", ethers.concat([MAGIC, "0x" + "00".repeat(27)])],
        ["true", ethers.zeroPadValue("0x01", 32)],
        ["the word on the wrong side", ethers.zeroPadValue(MAGIC, 32)],
        ["zero", ethers.ZeroHash],
      ] as const) {
        it(`does not take "${name}" for a yes`, async () => {
          await wallet.answerWith(answer);
          await expect(campaign.connect(bob).fillOrder(await order(), "0x1234", u(1))).to.be.revertedWithCustomError(
            campaign,
            "BadSignature"
          );
        });
      }

      it("takes the word with anything after it: the answer is its first 32 bytes", async () => {
        await wallet.answerWith(ethers.concat([MAGIC, "0x" + ZEROS, "0x" + "ff".repeat(64)]));
        await expect(campaign.connect(bob).fillOrder(await order(), "0x1234", u(1))).to.emit(campaign, "OrderFilled");
      });

      it("refuses a contract that is no wallet, and an address with no code", async () => {
        for (const maker of [await usdc.getAddress(), await factory.getAddress(), richard.address]) {
          const ask = await order({ maker });
          await expect(
            campaign.connect(bob).fillOrder(ask, wrapped(await signOrder(carol, ask)), u(1))
          ).to.be.revertedWithCustomError(campaign, "BadSignature");
        }
      });
    });

    it("bulk-cancel via invalidateOrdersBelow", async () => {
      const order = {
        maker: alice.address, isSell: true, cohortId: 1n,
        shareAmount: u(10), usdcAmount: u(10), nonce: 5n, deadline: BigInt(2_000_000_000),
        accRay: 0n,
      };
      const sig = await signOrder(alice, order);
      await campaign.connect(alice).invalidateOrdersBelow(6); // kills nonce < 6
      await expect(campaign.connect(bob).fillOrder(order, sig, u(1))).to.be.revertedWithCustomError(
        campaign, "OrderInactive"
      );
    });
  });

  // ───────────────────────── creator role ─────────────────────────

  describe("creator role", () => {
    it("names the address that created the campaign", async () => {
      expect(await campaign.creator()).to.equal(creator.address);
      await expect(factory.connect(alice).createCampaign(await usdc.getAddress()))
        .to.emit(factory, "CampaignCreated")
        .withArgs(anyValue, alice.address, await usdc.getAddress());
    });

    it("lets only the creator withdraw, return funds and close the pool", async () => {
      await campaign.connect(alice).deposit(u(100));
      await campaign.connect(creator).withdraw(u(50));
      for (const call of [
        () => campaign.connect(alice).withdraw(u(10)),
        () => campaign.connect(alice).returnFunds(u(10), 1),
        () => campaign.connect(alice).returnFundsToAll(u(10)),
        () => campaign.connect(alice).closePool(),
      ]) {
        await expect(call()).to.be.revertedWithCustomError(campaign, "NotCreator");
      }
    });
  });

  // ───────────────────────── closing the pool ─────────────────────────

  describe("closePool", () => {
    it("starts open, closes once, and never reopens", async () => {
      expect(await campaign.poolClosed()).to.equal(false);
      await expect(campaign.connect(creator).closePool()).to.emit(campaign, "PoolClosed");
      expect(await campaign.poolClosed()).to.equal(true);
      await expect(campaign.connect(creator).closePool()).to.be.revertedWithCustomError(
        campaign, "DepositsClosed"
      );
      expect(await campaign.poolClosed()).to.equal(true);
    });

    it("refuses every deposit after close, from old and new believers alike", async () => {
      await campaign.connect(alice).deposit(u(100));
      await campaign.connect(creator).closePool();
      for (const who of [alice, bob, creator]) {
        await expect(campaign.connect(who).deposit(u(1))).to.be.revertedWithCustomError(
          campaign, "DepositsClosed"
        );
      }
      expect(await campaign.poolTotal()).to.equal(u(100));
      await expectSolvent();
    });

    it("keeps refunds, withdrawals, returns, claims and the premarket working", async () => {
      await campaign.connect(alice).deposit(u(100));
      await campaign.connect(bob).deposit(u(100));
      await campaign.connect(creator).withdraw(u(100)); // cohort 1, f = 0.5
      await campaign.connect(creator).closePool();
      await expectSolvent();

      // believers take back what the creator has not taken
      await expect(campaign.connect(alice).refund(u(20))).to.emit(campaign, "Refunded");
      expect(await campaign.refundableOf(alice.address)).to.equal(u(30));

      // the creator takes part of what is left: pool 80 (alice 30, bob 50), f = 0.5
      await expect(campaign.connect(creator).withdraw(u(40))).to.emit(campaign, "Withdrawn");
      expect(await campaign.currentCohort()).to.equal(2);

      // the creator returns funds both ways, and believers claim them
      await expect(campaign.connect(creator).returnFunds(u(100), 1)).to.emit(campaign, "FundsReturned");
      await expect(campaign.connect(creator).returnFundsToAll(u(30))).to.emit(campaign, "FundsReturnedToAll");
      await expect(campaign.connect(alice).claim([1, 2])).to.emit(campaign, "Claimed");
      await expectSolvent();

      // shares still move, by transfer and through the premarket
      await expect(campaign.connect(alice).transferShares(1, carol.address, u(5))).to.emit(
        campaign, "SharesTransferred"
      );
      await campaign.settleTo(bob.address, 2);
      const ask = {
        maker: bob.address, isSell: true, cohortId: 1n,
        shareAmount: u(5), usdcAmount: u(5), nonce: 1n, deadline: FAR, accRay: await accRay(1),
      };
      await expect(
        campaign.connect(tom).fillOrder(ask, await signOrder(bob, ask), u(5))
      ).to.emit(campaign, "OrderFilled");
      expect(await campaign.cohortSharesOf(tom.address, 1)).to.equal(u(5));
      await expectSolvent();

      // in the end everyone can still take everything out
      for (const who of [alice, bob]) {
        const left = await campaign.refundableOf(who.address);
        if (left > 0n) await campaign.connect(who).refund(left);
      }
      for (const who of [alice, bob, carol, tom]) {
        if ((await campaign.pendingRewardOf(who.address, [1, 2])) > 0n) {
          await campaign.connect(who).claim([1, 2]);
        }
      }
      expect(await campaign.poolTotal()).to.equal(0);
      expect(await campaign.rewardReserves()).to.be.lessThan(10n); // rounding dust only
      await expectSolvent();
    });
  });

  // ───────────────────────── hardening ─────────────────────────

  describe("hardening", () => {
    it("rejects dust withdrawals that would spam cohorts", async () => {
      await campaign.connect(alice).deposit(u(5000)); // pool 5000; 0.01% = 0.5
      await expect(campaign.connect(creator).withdraw(u("0.4"))).to.be.revertedWithCustomError(
        campaign, "DustWithdraw"
      );
      await expect(campaign.connect(creator).withdraw(u("0.5"))).to.emit(campaign, "Withdrawn");
    });

    it("lets the last refunder take what is left when rounding left the pool short", async () => {
      // three equal balances, then a withdrawal whose fraction does not divide evenly
      for (const who of [alice, bob, tom]) await campaign.connect(who).deposit(u(100));
      await campaign.connect(creator).withdraw(100_000_001n); // f = 0.333333336666…
      // each conversion rounds down: 33_333_333 each, so the balances keep 2 units more than the pool
      expect(await campaign.poolTotal()).to.equal(199_999_999n);
      const balance = 66_666_667n; // 100_000_000 - 33_333_333, what each believer is owed
      await campaign.connect(alice).refund(balance);
      await campaign.connect(bob).refund(balance);
      expect(await campaign.poolTotal()).to.equal(66_666_665n);

      // tom asks for his whole balance; the pool pays what it has instead of reverting
      const before = await usdc.balanceOf(tom.address);
      await expect(campaign.connect(tom).refund(balance)).to.emit(campaign, "Refunded").withArgs(tom.address, 66_666_665n);
      expect((await usdc.balanceOf(tom.address)) - before).to.equal(66_666_665n);
      expect(await campaign.poolTotal()).to.equal(0);
      await expectSolvent();
    });

    it("settleTo lets a backlogged user catch up in bounded chunks", async () => {
      await campaign.connect(alice).deposit(u(5000));
      // create several cohorts while alice is dormant
      for (let i = 0; i < 6; i++) await campaign.connect(creator).withdraw(u(100));
      expect(await campaign.currentCohort()).to.equal(6);
      expect(await campaign.settledUpTo(alice.address)).to.equal(0);

      // catch up in two chunks of 3
      await campaign.settleTo(alice.address, 3);
      expect(await campaign.settledUpTo(alice.address)).to.equal(3);
      await campaign.settleTo(alice.address, 6);
      expect(await campaign.settledUpTo(alice.address)).to.equal(6);

      // shares across all cohorts are materialised and refund still works
      let totalShares = 0n;
      for (let n = 1; n <= 6; n++) totalShares += await campaign.cohortSharesOf(alice.address, n);
      expect(totalShares).to.be.greaterThan(0n);
      await expect(campaign.connect(alice).refund(await campaign.refundableOf(alice.address))).to.emit(
        campaign, "Refunded"
      );
    });

    it("token must be a contract", async () => {
      const impl = await (await ethers.getContractFactory("CampaignV4")).deploy();
      const f = (await (await ethers.getContractFactory("CampaignV4Factory")).deploy(
        await impl.getAddress()
      )) as unknown as CampaignV4Factory;
      await f.setToken(alice.address, true); // EOA "token"
      await expect(f.connect(creator).createCampaign(alice.address)).to.be.revertedWithCustomError(
        await ethers.getContractAt("CampaignV4", await impl.getAddress()),
        "TokenNotContract"
      );
    });

    it("tells its own campaigns from contracts that only look like one", async () => {
      expect(await factory.isCampaign(await campaign.getAddress())).to.equal(true);

      // The very same code, from a factory of somebody else. It answers every question as ours do.
      const copies = (await (await ethers.getContractFactory("CampaignV4Factory")).deploy(
        await factory.implementation()
      )) as unknown as CampaignV4Factory;
      await copies.setToken(await usdc.getAddress(), true);
      await copies.connect(bob).createCampaign(await usdc.getAddress());
      const [copy] = await copies.getCampaigns();

      expect(await factory.isCampaign(copy)).to.equal(false);
      expect(await factory.isCampaign(await factory.implementation())).to.equal(false);
      expect(await factory.isCampaign(bob.address)).to.equal(false);
    });

    it("factory ownership transfer is two-step", async () => {
      await factory.connect(owner).transferOwnership(alice.address);
      expect(await factory.owner()).to.equal(owner.address); // not yet
      expect(await factory.pendingOwner()).to.equal(alice.address);
      await expect(factory.connect(bob).acceptOwnership()).to.be.revertedWithCustomError(
        factory,
        "NotPendingOwner"
      );
      await factory.connect(alice).acceptOwnership();
      expect(await factory.owner()).to.equal(alice.address);
      await expect(
        factory.connect(owner).setToken(await usdc.getAddress(), true)
      ).to.be.revertedWithCustomError(factory, "NotOwner");
    });
  });
});
