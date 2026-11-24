import { publicQuotationGuard } from './core/guards/public-quotation.guard';
import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { legalAcceptanceGuard } from './core/guards/legal-acceptance.guard';

const autoCatalog = () => import('./pages/auto-catalog/auto-catalog.component').then(module => module.AutoCatalogComponent);

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: autoCatalog },
  { path: 'repuestos', loadComponent: autoCatalog },
  {
    path: 'dashboard/desarmaduria',
    loadComponent: () => import('./pages/auto-catalog/auto-inventory.component').then(module => module.AutoInventoryComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'ferreteria' }
  },
  {
    path: '',
    loadComponent: () => import('./layouts/public-layout/public-layout.component').then((module) => module.PublicLayoutComponent),
    children: [
      {
        path: 'buscar',
        loadComponent: () => import('./pages/catalog-search/catalog-search.component').then((module) => module.CatalogSearchComponent)
      },
  {
    path: 'dashboard/maestro',
    loadComponent: () => import('./pages/dashboard-maestro/dashboard-maestro.component').then((module) => module.DashboardMaestroComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'maestro' }
  },
  {
    path: 'dashboard/maestro/producto-detalle',
    redirectTo: 'producto'
  },
  {
    path: 'dashboard/maestro/cotizaciones/nuevo',
    canDeactivate: [(component: {canLeave:()=>boolean})=>component.canLeave()],
    loadComponent: () => import('./pages/proyecto-detalle/proyecto-detalle.component').then((module) => module.ProyectoDetalleComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'maestro' }
  },
  {
    path: 'dashboard/maestro/cotizaciones/:projectId',
    canDeactivate: [(component: {canLeave:()=>boolean})=>component.canLeave()],
    loadComponent: () => import('./pages/proyecto-detalle/proyecto-detalle.component').then((module) => module.ProyectoDetalleComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'maestro' }
  },
  {
    path: 'dashboard/maestro/proyectos/nuevo',
    redirectTo: 'dashboard/maestro/cotizaciones/nuevo',
    pathMatch: 'full'
  },
  {
    path: 'dashboard/maestro/proyectos/:projectId',
    redirectTo: 'dashboard/maestro/cotizaciones/:projectId',
    pathMatch: 'full'
  },
  {
    path: 'cuenta/contrato-ferreteria',
    loadComponent: () => import('./pages/store-agreement/store-agreement.component').then((module) => module.StoreAgreementComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'ferreteria' }
  },
  {
    path: 'dashboard/ferreteria',
    canDeactivate: [(component: {canLeave:()=>Promise<boolean>|boolean})=>component.canLeave()],
    loadComponent: () => import('./pages/dashboard-ferreteria/dashboard-ferreteria.component').then((module) => module.DashboardFerreteriaComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard, () => {
      const user = inject(AuthService).currentUser();
      const router = inject(Router);
      return user?.businessType === 'desarmaduria' ? router.parseUrl('/dashboard/desarmaduria') : true;
    }],
    data: { role: 'ferreteria' }
  },
      { path: 'categorias/:slug', loadComponent: () => import('./pages/catalog-landing/catalog-landing.component').then(m=>m.CatalogLandingComponent), data: { catalogKind:'categorias' } },
      { path: 'familias/:slug', loadComponent: () => import('./pages/catalog-landing/catalog-landing.component').then(m=>m.CatalogLandingComponent), data: { catalogKind:'familias' } },
      { path: 'marcas/:slug', loadComponent: () => import('./pages/catalog-landing/catalog-landing.component').then(m=>m.CatalogLandingComponent), data: { catalogKind:'marcas' } },
      { path: 'producto', loadComponent: () => import('./pages/producto-detalle/producto-detalle.component').then((module) => module.ProductoDetalleComponent) },
      { path: 'productos/:slug', loadComponent: () => import('./pages/producto-detalle/producto-detalle.component').then((module) => module.ProductoDetalleComponent) },
      { path: 'lista', redirectTo: 'cotizaciones', pathMatch: 'full' },
      { path: 'cotizaciones', canActivate: [publicQuotationGuard], loadComponent: () => import('./pages/guest-quotations/guest-quotations.component').then(module => module.GuestQuotationsComponent) },
      { path: 'cotizaciones/nueva', canActivate: [publicQuotationGuard], canDeactivate: [(component: {canLeave:()=>boolean})=>component.canLeave()],
    loadComponent: () => import('./pages/proyecto-detalle/proyecto-detalle.component').then(module => module.ProyectoDetalleComponent), data: { localQuotation: true } },
      { path: 'cotizaciones/local/:projectId', canActivate: [publicQuotationGuard], canDeactivate: [(component: {canLeave:()=>boolean})=>component.canLeave()],
    loadComponent: () => import('./pages/proyecto-detalle/proyecto-detalle.component').then(module => module.ProyectoDetalleComponent), data: { localQuotation: true } },
      { path: 'maestros', loadComponent: () => import('./pages/public/maestros/maestros.component').then((module) => module.MaestrosComponent) },
      { path: 'ferreterias/:storeId', loadComponent: () => import('./pages/public/ferreterias/ferreterias.component').then((module) => module.FerreteriasComponent) },
      { path: 'ferreterias', loadComponent: () => import('./pages/public/ferreterias/ferreterias.component').then((module) => module.FerreteriasComponent) },
      { path: 'contacto', loadComponent: () => import('./pages/public/contacto/contacto.component').then((module) => module.ContactoComponent) },
      { path: 'terminos-condiciones', loadComponent: () => import('./pages/public/terminos/terminos.component').then((module) => module.TerminosComponent) },
      { path: 'privacidad', loadComponent: () => import('./pages/public/privacidad/privacidad.component').then((module) => module.PrivacidadComponent) },
      { path: 'propiedad-intelectual', loadComponent: () => import('./pages/public/propiedad-intelectual/propiedad-intelectual.component').then((module) => module.PropiedadIntelectualComponent) },
      { path: 'desuscribir', loadComponent: () => import('./pages/public/unsubscribe/unsubscribe.component').then((module) => module.UnsubscribeComponent) },
      { path: 'reportar-precio', loadComponent: () => import('./pages/public/price-report/price-report.component').then((module) => module.PriceReportComponent) },
      { path: 'preguntas-frecuentes', loadComponent: () => import('./pages/public/preguntas-frecuentes/preguntas-frecuentes.component').then((module) => module.PreguntasFrecuentesComponent) }
    ]
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/auth/login/login.component').then((module) => module.LoginComponent)
  },
  {
    path: 'registro',
    loadComponent: () => import('./pages/auth/register/register.component').then((module) => module.RegisterComponent)
  },
  {
    path: 'recuperar-clave',
    loadComponent: () => import('./pages/auth/forgot-password/forgot-password.component').then((module) => module.ForgotPasswordComponent)
  },
  {
    path: 'auth',
    redirectTo: 'login',
    pathMatch: 'full'
  },
  {
    path: 'cuenta/privacidad-datos',
    loadComponent: () => import('./pages/privacy-center/privacy-center.component').then((module) => module.PrivacyCenterComponent),
    canActivate: [authGuard]
  },
  {
    path: 'cuenta/cambiar-contrasena',
    loadComponent: () => import('./pages/auth/change-password/change-password.component').then((module) => module.ChangePasswordComponent),
    canActivate: [authGuard]
  },
  {
    path: 'dashboard/admin',
    redirectTo: 'dashboard/admin/validaciones',
    pathMatch: 'full'
  },
  {
    path: 'dashboard/admin/validaciones',
    loadComponent: () => import('./pages/dashboard-admin-validaciones/dashboard-admin-validaciones.component').then((module) => module.DashboardAdminValidacionesComponent),
    canActivate: [authGuard, legalAcceptanceGuard, roleGuard],
    data: { role: 'admin' }
  },
  {
    path: '**',
    loadComponent: () => import('./pages/not-found.component').then(m => m.NotFoundComponent)
  }
];
