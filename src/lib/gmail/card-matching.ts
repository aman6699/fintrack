export type CreditCardAccount = { id: string; name: string; last_four: string | null };
export type CardMatchStatus = "matched" | "suggested" | "needs_selection" | "no_active_card" | "selected";
export type CardMatch = { status: CardMatchStatus; accountId: string | null };

export function matchCreditCardDestination(
 destinationLastFour: string | null,
 activeCards: CreditCardAccount[],
 savedDestinationId: string | null = null,
): CardMatch {
 if (savedDestinationId && activeCards.some(card => card.id === savedDestinationId)) {
  return { status: "selected", accountId: savedDestinationId };
 }
 if (activeCards.length === 0) return { status: "no_active_card", accountId: null };
 if (destinationLastFour) {
  const matches = activeCards.filter(card => card.last_four === destinationLastFour);
  if (matches.length === 1) return { status: "matched", accountId: matches[0].id };
  return { status: "needs_selection", accountId: null };
 }
 if (activeCards.length === 1) return { status: "suggested", accountId: activeCards[0].id };
 return { status: "needs_selection", accountId: null };
}
