import { branchManagementEnabled } from '../../functions/src/automotive/seller-plans';
import { inject } from '@angular/core';
import { Routes, Router, CanActivateFn } from '@angular/router';
import { AutoClient } from './automotive/client';
const signedIn: CanActivateFn = async (_route, state) => {
  if (typeof window === 'undefined') return true;
  const client = inject(AutoClient),
    router = inject(Router);
  await client.ready();
  return client.user()
    ? true
    : router.createUrlTree(['/login'], { queryParams: { next: state.url } });
};
const accepted: CanActivateFn = async (route, state) => {
  if (typeof window === 'undefined') return true;
  const client = inject(AutoClient),
    router = inject(Router);
  await client.ready();
  if (!client.user())
    return router.createUrlTree(['/login'], {
      queryParams: { next: state.url },
    });
  if (route.data['admin'] && !client.profile()?.verified)
    return router.createUrlTree(['/verificar-correo'], {
      queryParams: { next: state.url },
    });
  if (!client.profile()?.accepted)
    return router.createUrlTree(['/cuenta'], {
      queryParams: { next: state.url },
    });
  if (route.data['admin'] && !client.profile()?.admin)
    return router.createUrlTree(['/cuenta']);
  if (
    route.data['seller'] &&
    client.profile()?.store &&
    !client.profile()?.verified
  )
    return router.createUrlTree(['/verificar-correo'], {
      queryParams: { next: state.url },
    });
  if (route.data['seller'] && !client.profile()?.store)
    return router.createUrlTree(['/publicar-mi-negocio'],{queryParams:route.queryParams['tab']==='ads'?{from:'ads'}:{}});
  if (
    route.data['seller'] &&
    client.profile()?.showPlanWelcome &&
    route.queryParams['tab'] !== 'subscription' && route.queryParams['tab'] !== 'ads' &&
    route.queryParams['billing'] !== 'return'
  )
    return router.createUrlTree(['/mi-negocio'], {
      queryParams: { tab: 'subscription' },
    });
  return true;
};
const catalog = () => import('./automotive/catalog').then((m) => m.CatalogPage);
const detail = () => import('./automotive/detail').then((m) => m.DetailPage);
const access = () => import('./automotive/access').then((m) => m.AccessPage);
const businessRegistration = () =>
  import('./automotive/business-registration').then(
    (m) => m.BusinessRegistrationPage,
  );
const info = () => import('./automotive/info').then((m) => m.InfoPage);
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: catalog },
  { path: 'publicidad', loadComponent:()=>import('./automotive/advertising').then(m=>m.AdvertisingPage) },
  { path: 'buscar', loadComponent: catalog },
  { path: 'repuestos', loadComponent: catalog },
  ...['piezas', 'autos', 'negocios'].flatMap((kind) => [
    { path: kind + '/:id/:slug', loadComponent: detail },
    { path: kind + '/:id', loadComponent: detail },
  ]),
  {
    path: 'negocios',
    loadComponent: () =>
      import('./automotive/detail').then((m) => m.DirectoryPage),
  },
  {
    path: 'sucursales',
    canActivate: [
      (route) => {
        if (!branchManagementEnabled) {
          if (typeof window !== 'undefined') sessionStorage.removeItem('trovio.invite');
          return inject(Router).parseUrl('/cuenta');
        }
        if (
          typeof window !== 'undefined' &&
          route.fragment &&
          /^[a-f0-9]{64}$/.test(route.fragment)
        ) {
          sessionStorage.setItem('trovio.invite', route.fragment);
          return inject(Router).parseUrl('/sucursales');
        }
        return true;
      },
      accepted,
    ],
    loadComponent: () =>
      import('./automotive/branches').then((m) => m.BranchPage),
  },
  {
    path: 'mi-negocio',
    loadComponent: () =>
      import('./automotive/inventory').then((m) => m.InventoryPage),
    canActivate: [accepted],
    data: { seller: true },
    canDeactivate: [
      (component: any) => !inject(AutoClient).user() || component.canLeave(),
    ],
  },
  {
    path: 'admin/visibilidad',
    loadComponent: () => import('./automotive/store-visibility').then((m) => m.StoreVisibility),
    canActivate: [accepted],
    data: { admin: true },
  },
  {
    path: 'admin/publicar',
    loadComponent: () => import('./automotive/external-admin').then((m) => m.AdminPublish),
    canActivate: [accepted],
    data: { admin: true },
  },
  {
    path: 'admin',
    loadComponent: () => import('./automotive/admin').then((m) => m.AdminPage),
    canActivate: [accepted],
    data: { admin: true },
  },
  { path: 'login', loadComponent: access, data: { mode: 'login' } },
  { path: 'registro', loadComponent: businessRegistration },
  { path: 'recuperar-clave', loadComponent: access, data: { mode: 'recover' } },
  { path: 'verificar-correo', loadComponent: access, data: { mode: 'verify' } },
  {
    path: 'cuenta',
    loadComponent: () =>
      import('./automotive/access').then((m) => m.AccountPage),
    canActivate: [signedIn],
  },
  { path: 'cuenta/privacidad-datos', redirectTo: 'cuenta', pathMatch: 'full' },
  {
    path: 'publicar-mi-negocio',
    loadComponent: businessRegistration,
  },
  {
    path: 'invitacion',
    redirectTo: 'publicar-mi-negocio',
    pathMatch: 'full',
  },
  {
    path: 'terminos-condiciones',
    loadComponent: info,
    data: { mode: 'terms' },
  },
  { path: 'privacidad', loadComponent: info, data: { mode: 'privacy' } },
  { path: 'contacto', loadComponent: info, data: { mode: 'contact' } },
  { path: 'ayuda', loadComponent: info, data: { mode: 'help' } },
  { path: 'preguntas-frecuentes', loadComponent: info, data: { mode: 'help' } },
  {
    path: 'propiedad-intelectual',
    loadComponent: info,
    data: { mode: 'terms' },
  },
  {
    path: '**',
    loadComponent: () =>
      import('./automotive/unavailable').then((m) => m.UnavailablePage),
  },
];
