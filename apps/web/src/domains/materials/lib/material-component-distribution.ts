export function materialComponentDistributionIssue(
  component: { type: string; assets?: Record<string, unknown> | null },
  routeHash: string | null | undefined,
) {
  if (!routeHash || component.assets?.delivery_route_hash === routeHash) return null;
  return component.assets?.delivery_route_hash
    ? `${component.type} pertenece a otra distribución`
    : `${component.type} no tiene distribución registrada`;
}
