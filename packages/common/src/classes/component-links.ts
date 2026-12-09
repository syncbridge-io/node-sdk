/*
 * How an element listens to its components: wired at its init, and for an
 * entry of a hot-plug slot put in or taken away as it runs, by the app
 * factory. Kept out of the element itself - modules extend it, and a name
 * of theirs must not meet one of these - and out of the package's exports.
 */
import { ServiceStatus } from '../models/index.js';
import type { BaseElement } from './base-element.js';
import type { ComponentBase } from './component-base.js';

type Listener = (...args: any[]) => void;

/** What its owner listens to on each component, to stop when taken away */
const links = new WeakMap<ComponentBase, [string, Listener][]>();

/** An element's own state, which the methods of its class keep protected */
const contextOf = (element: BaseElement): BaseElement.Context =>
  (element as any)._context;

/** Whether an element's `init()` has run: once, at its first start */
export function isInitialized(element: BaseElement): boolean {
  return !!contextOf(element).initialized;
}

/**
 * Its owner listens to a component: its status, its lines, and what its
 * own components tell, told up
 */
export function attachComponent(
  owner: BaseElement,
  component: ComponentBase,
): void {
  if (links.has(component)) return;
  const listeners: [string, Listener][] = [
    [
      'component-status-change',
      (...args) => owner.emitAsyncSafe('component-status-change', ...args),
    ],
    /* Its lines, and its own components', told up to the app */
    [
      'line-change',
      (kind, line) =>
        owner.emitSafe('component-line-change', component, kind, line),
    ],
    [
      'component-line-change',
      (...args) => owner.emitSafe('component-line-change', ...args),
    ],
    /* Its own components put in or taken away as it runs, told up */
    [
      'component-added',
      (...args) => owner.emitAsyncSafe('component-added', ...args),
    ],
    [
      'component-removed',
      (...args) => owner.emitAsyncSafe('component-removed', ...args),
    ],
    [
      'status-change',
      (status, statusMessage) =>
        statusChanged(owner, () =>
          owner.emitSafe(
            'component-status-change',
            component,
            status,
            statusMessage,
          ),
        ),
    ],
  ];
  for (const [event, listener] of listeners) component.on(event, listener);
  links.set(component, listeners);
  /* Those it set before it was listened to: told now */
  for (const kind of ['glance', 'activity'] as const)
    if (component[kind])
      owner.emitSafe('component-line-change', component, kind, component[kind]);
}

/**
 * Its owner no longer listens to a component taken away as it runs, nor
 * counts its status: one unhealthy no longer keeps it unhealthy
 */
export function detachComponent(
  owner: BaseElement,
  component: ComponentBase,
): void {
  const listeners = links.get(component);
  if (!listeners) return;
  for (const [event, listener] of listeners)
    component.removeListener(event, listener);
  links.delete(component);
  statusChanged(owner);
}

/**
 * An owner's status counted anew from its components', `tell` told in
 * between; its own status change told when it changed
 */
function statusChanged(owner: BaseElement, tell?: () => void) {
  const oldStatus = owner.status;
  const oldStatusMessage = owner.statusMessage;
  calculateStatus(owner);
  tell?.();
  if (owner.status !== oldStatus || owner.statusMessage !== oldStatusMessage)
    (owner as any).onStatusChange();
}

/**
 * Its status as its components make it: unhealthy, or starting, while one
 * of them is so as it runs; its own otherwise
 */
function calculateStatus(owner: BaseElement): void {
  const context = contextOf(owner);
  /** Reset counters */
  context.statusIndicators = context.statusIndicators || {};
  Object.keys(ServiceStatus).forEach(key => {
    context.statusIndicators[key] = {
      count: 0,
      components: [],
      componentNames: [],
    };
  });
  Object.values(owner.components).forEach(comp => {
    const counter = context.statusIndicators[comp.status];
    counter.count++;
    counter.components.push(comp);
    counter.componentNames.push(comp.name);
  });
  context.calculatedStatus = undefined;
  context.calculatedStatusMessage = undefined;
  /** If there are one or more unhealthy components, set calculatedStatus to unhealthy */
  if (
    context.status === ServiceStatus.started ||
    context.status === ServiceStatus.starting
  ) {
    for (const _status of [ServiceStatus.unhealthy, ServiceStatus.starting]) {
      for (const cmp of Object.values(owner.components)) {
        if (cmp.status === _status) {
          context.calculatedStatus = _status;
          if (_status === ServiceStatus.unhealthy)
            context.calculatedStatusMessage = cmp.statusMessage;
          break;
        }
      }
    }
  }
}
