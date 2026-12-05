// Real alert destinations are provisioned by the operator for each organization.
export function organizationDestination(organizationId, field) {
    const routes = JSON.parse(Deno.env.get('SENTINEL_NOTIFICATION_ROUTES') || '{}');
    if (!routes || !Object.hasOwn(routes, organizationId)) return null;
    const value = routes[organizationId]?.[field];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}
