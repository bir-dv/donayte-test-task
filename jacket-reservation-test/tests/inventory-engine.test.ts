import { describe, expect, it } from "vitest";
import {
  createEngine,
  expireOffer,
  fulfillPayment,
  releaseJackets,
  soldCount,
} from "../src/lib/inventory-engine";

describe("jacket reservation rules", () => {
  it("offers the first 3 jackets to the first 3 people only", () => {
    const state = createEngine();
    const offers = releaseJackets(state);

    expect(offers).toHaveLength(3);
    expect(offers.map((offer) => offer.personId)).toEqual(["p1", "p2", "p3"]);
    expect(state.people[3].status).toBe("waiting");
  });

  it("does not create a second drop of 3 offers", () => {
    const state = createEngine();
    releaseJackets(state);
    const second = releaseJackets(state);

    expect(second).toHaveLength(3);
    expect(state.offers).toHaveLength(3);
  });

  it("moves an unpaid expired hold to the next person", () => {
    const state = createEngine();
    const [first] = releaseJackets(state);
    const next = expireOffer(state, first.id);

    expect(next?.personId).toBe("p4");
    expect(state.people[0].status).toBe("expired");
    expect(state.jackets[0].heldBy).toBe("p4");
  });

  it("sells a jacket once even if Stripe sends the same event 20 times", () => {
    const state = createEngine();
    const [first] = releaseJackets(state);

    const results = Array.from({ length: 20 }, () =>
      fulfillPayment(state, first.id, "evt_same"),
    );

    expect(results[0]).toBe("sold");
    expect(results.slice(1).every((result) => result === "duplicate_event")).toBe(
      true,
    );
    expect(soldCount(state)).toBe(1);
    expect(state.charges).toEqual(["p1"]);
  });

  it("refunds a late payment after the jacket moved to the next person", () => {
    const state = createEngine();
    const [first] = releaseJackets(state);
    expireOffer(state, first.id);

    const result = fulfillPayment(state, first.id, "evt_late");

    expect(result).toBe("refund_required");
    expect(soldCount(state)).toBe(0);
    expect(state.refunds).toEqual(["p1"]);
    expect(state.jackets[0].heldBy).toBe("p4");
  });

  it("never sells more than 3 jackets", () => {
    const state = createEngine();
    const offers = releaseJackets(state);

    for (const offer of offers) {
      fulfillPayment(state, offer.id, `evt_${offer.id}`);
    }

    const extra = fulfillPayment(state, offers[0].id, "evt_extra");
    expect(soldCount(state)).toBe(3);
    expect(extra).toBe("already_paid");
  });
});
