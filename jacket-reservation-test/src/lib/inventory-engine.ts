export type EnginePerson = {
  id: string;
  position: number;
  status: "waiting" | "offered" | "paid" | "expired";
};

export type EngineJacket = {
  id: number;
  status: "available" | "held" | "sold";
  heldBy: string | null;
  soldTo: string | null;
};

export type EngineOffer = {
  id: string;
  jacketId: number;
  personId: string;
  status: "active" | "paid" | "expired" | "refunded";
};

export type EngineState = {
  jackets: EngineJacket[];
  people: EnginePerson[];
  offers: EngineOffer[];
  processedEvents: Set<string>;
  charges: string[];
  refunds: string[];
};

export function createEngine(): EngineState {
  return {
    jackets: [1, 2, 3].map((id) => ({
      id,
      status: "available",
      heldBy: null,
      soldTo: null,
    })),
    people: Array.from({ length: 50 }, (_, index) => ({
      id: `p${index + 1}`,
      position: index + 1,
      status: "waiting" as const,
    })),
    offers: [],
    processedEvents: new Set(),
    charges: [],
    refunds: [],
  };
}

export function releaseJackets(state: EngineState) {
  if (state.offers.length > 0) {
    return state.offers.filter((offer) => offer.status === "active");
  }

  for (const jacket of state.jackets) {
    const person = state.people.find((entry) => entry.status === "waiting");
    if (!person) break;
    const offer: EngineOffer = {
      id: `offer-${jacket.id}-${person.id}`,
      jacketId: jacket.id,
      personId: person.id,
      status: "active",
    };
    state.offers.push(offer);
    jacket.status = "held";
    jacket.heldBy = person.id;
    person.status = "offered";
  }

  return state.offers.filter((offer) => offer.status === "active");
}

export function expireOffer(state: EngineState, offerId: string) {
  const offer = state.offers.find((entry) => entry.id === offerId);
  if (!offer || offer.status !== "active") return null;

  const jacket = state.jackets.find((entry) => entry.id === offer.jacketId)!;
  if (jacket.status === "sold") {
    offer.status = "expired";
    return null;
  }

  offer.status = "expired";
  const person = state.people.find((entry) => entry.id === offer.personId)!;
  if (person.status === "offered") person.status = "expired";
  jacket.status = "available";
  jacket.heldBy = null;

  const nextPerson = state.people.find((entry) => entry.status === "waiting");
  if (!nextPerson) return null;

  const nextOffer: EngineOffer = {
    id: `offer-${jacket.id}-${nextPerson.id}`,
    jacketId: jacket.id,
    personId: nextPerson.id,
    status: "active",
  };
  state.offers.push(nextOffer);
  jacket.status = "held";
  jacket.heldBy = nextPerson.id;
  nextPerson.status = "offered";
  return nextOffer;
}

export function fulfillPayment(
  state: EngineState,
  offerId: string,
  eventId: string,
) {
  if (state.processedEvents.has(eventId)) {
    return "duplicate_event";
  }

  const offer = state.offers.find((entry) => entry.id === offerId);
  if (!offer) return "missing_offer";

  if (offer.status === "paid") {
    state.processedEvents.add(eventId);
    return "already_paid";
  }

  const jacket = state.jackets.find((entry) => entry.id === offer.jacketId)!;
  const soldCount = state.jackets.filter((entry) => entry.status === "sold").length;

  const jacketTakenBySomeoneElse =
    (jacket.status === "sold" && jacket.soldTo !== offer.personId) ||
    (jacket.status === "held" && jacket.heldBy !== offer.personId);

  if (jacketTakenBySomeoneElse || soldCount >= 3) {
    state.refunds.push(offer.personId);
    offer.status = "refunded";
    state.processedEvents.add(eventId);
    return "refund_required";
  }

  offer.status = "paid";
  jacket.status = "sold";
  jacket.heldBy = null;
  jacket.soldTo = offer.personId;
  const person = state.people.find((entry) => entry.id === offer.personId)!;
  person.status = "paid";
  state.charges.push(offer.personId);
  state.processedEvents.add(eventId);
  return "sold";
}

export function soldCount(state: EngineState) {
  return state.jackets.filter((jacket) => jacket.status === "sold").length;
}
