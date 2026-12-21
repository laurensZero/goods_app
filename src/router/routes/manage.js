import { isPaymentsVisible } from '@/config/paymentsFeature'

/**
 * 支付模块「仅自己可见」（开关见 src/config/paymentsFeature.js）。
 * 关闭时**不注册路由**，直接落到 404 catch-all（redirect '/'）——
 * 比注册后再拦截更彻底，普通用户即使手输 URL 也进不来。
 * 注意这只是体验层的门，真正的权限判定在后端 PAY_MOCK_ADMIN_IDS。
 */
const paymentRoutes = isPaymentsVisible() ? [
  {
    path: '/manage/payments',
    name: 'manage-payments',
    component: () => import('@/views/manage/PaymentCenterView.vue'),
    meta: { titleKey: 'manage.paymentsTitle' }
  },
  {
    path: '/pay/checkout/:outTradeNo',
    name: 'pay-checkout',
    component: () => import('@/views/pay/PayCheckoutView.vue'),
    meta: { titleKey: 'manage.paymentsCashierTitle' }
  }
] : []

export default [
  {
    path: '/manage/categories',
    name: 'manage-categories',
    component: () => import('@/views/manage/CategoryManageView.vue'),
    meta: { titleKey: 'nav.categoryManage' }
  },
  {
    path: '/manage/event-types',
    name: 'manage-event-types',
    component: () => import('@/views/events/EventTypeManageView.vue'),
    meta: { titleKey: 'nav.eventTypeManage' }
  },
  {
    path: '/manage/ips',
    name: 'manage-ips',
    component: () => import('@/views/manage/IpManageView.vue'),
    meta: { titleKey: 'nav.ipManage' }
  },
  {
    path: '/manage/custom-fields',
    name: 'manage-custom-fields',
    component: () => import('@/views/manage/CustomFieldManageView.vue'),
    meta: { titleKey: 'manage.customFields' }
  },
  {
    path: '/manage/characters',
    name: 'manage-characters',
    component: () => import('@/views/manage/CharacterManageView.vue'),
    meta: { titleKey: 'nav.characterManage' }
  },
  {
    path: '/manage/theme',
    name: 'manage-theme',
    component: () => import('@/views/manage/ThemeView.vue'),
    meta: { titleKey: 'nav.themeAppearance' }
  },
  {
    path: '/manage/settings',
    name: 'manage-settings',
    component: () => import('@/views/manage/ManageView.vue'),
    meta: { titleKey: 'nav.settings' }
  },
  {
    path: '/manage/export',
    name: 'manage-export',
    component: () => import('@/views/manage/ExportView.vue'),
    meta: { titleKey: 'manage.export' }
  },
  {
    path: '/manage/import',
    name: 'manage-import',
    component: () => import('@/views/manage/ImportView.vue'),
    meta: { titleKey: 'manage.import' }
  },
  {
    path: '/manage/sync',
    name: 'manage-sync',
    component: () => import('@/views/manage/SyncView.vue'),
    meta: { titleKey: 'nav.cloudSync' }
  },
  {
    path: '/manage/shares',
    name: 'manage-shares',
    component: () => import('@/views/manage/ShareManageView.vue'),
    meta: { titleKey: 'nav.manageShares' }
  },
  {
    path: '/manage/feedback',
    name: 'manage-feedback',
    component: () => import('@/views/manage/FeedbackView.vue'),
    meta: { titleKey: 'nav.feedback' }
  },
  {
    path: '/manage/guide',
    name: 'manage-guide',
    component: () => import('@/views/manage/GuideView.vue'),
    meta: { titleKey: 'nav.guide' }
  },
  {
    path: '/manage/guide/:section',
    name: 'manage-guide-section',
    component: () => import('@/views/manage/GuideSectionView.vue'),
    meta: { titleKey: 'nav.guide' }
  },
  {
    path: '/manage/about',
    name: 'manage-about',
    component: () => import('@/views/manage/AboutView.vue'),
    meta: { titleKey: 'nav.about' }
  },
  {
    path: '/manage/language',
    name: 'manage-language',
    component: () => import('@/views/manage/LanguageView.vue'),
    meta: { titleKey: 'nav.language' }
  },
  {
    path: '/manage/notifications',
    name: 'manage-notifications',
    component: () => import('@/views/manage/NotifySettingsView.vue'),
    meta: { titleKey: 'nav.notificationSettings' }
  },
  {
    path: '/manage/mcp',
    name: 'manage-mcp',
    component: () => import('@/views/manage/McpSettingsView.vue'),
    meta: { titleKey: 'nav.mcpService' }
  },
  {
    path: '/manage/mihoyo-features',
    name: 'mihoyo-features',
    component: () => import('@/views/mihoyo/MihoyoFeaturesView.vue'),
    meta: { titleKey: 'nav.mihoyoFeatures' }
  },
  {
    path: '/manage/ai-chat',
    name: 'manage-ai-chat',
    component: () => import('@/views/ai/AiChatView.vue'),
    meta: { titleKey: 'nav.aiChat' }
  },
  {
    path: '/manage/mihoyo-stock-monitor',
    name: 'mihoyo-stock-monitor',
    component: () => import('@/views/mihoyo/MihoyoStockMonitorView.vue'),
    meta: { titleKey: 'nav.mihoyoStockMonitor' },
    beforeEnter: () => ensureMihoyoFeaturesEnabled()
  },
  {
    path: '/mihoyo-new-arrivals',
    name: 'mihoyo-new-arrivals',
    component: () => import('@/views/mihoyo/MihoyoNewArrivalsView.vue'),
    meta: { titleKey: 'nav.mihoyoNewArrivals' },
    beforeEnter: () => ensureMihoyoFeaturesEnabled()
  },
  {
    path: '/manage/surveys',
    name: 'manage-surveys',
    component: () => import('@/views/manage/SurveyListView.vue'),
    meta: { titleKey: 'nav.surveys' }
  },
  ...paymentRoutes,
  {
    path: '/leaderboard/characters',
    name: 'character-leaderboard',
    component: () => import('@/views/manage/StatisticsView.vue'),
    meta: { titleKey: 'nav.dataStatistics', showTabBar: true, keepAlive: true }
  },
  {
    path: '/trash',
    name: 'trash',
    component: () => import('@/views/goods/TrashView.vue'),
    meta: { titleKey: 'nav.trash' }
  },
  {
    path: '/manage/sale-ledger',
    name: 'manage-sale-ledger',
    component: () => import('@/views/manage/SaleLedgerView.vue'),
    meta: { titleKey: 'nav.saleLedger' }
  },
  {
    path: '/manage/annual-report',
    name: 'manage-annual-report',
    component: () => import('@/views/manage/AnnualReportView.vue'),
    meta: { titleKey: 'nav.annualReport' },
    beforeEnter: () => ensureAnnualReportEnabled()
  },
  {
    path: '/recharge/month-cards',
    name: 'recharge-month-cards',
    component: () => import('@/views/recharge/MonthCardCalendarView.vue'),
    meta: { titleKey: 'nav.monthCardCalendar' }
  }
]

/**
 * 云端配置未启用（或尚未读到配置）时年度报告默认不显示。
 * - 已读到配置且关闭：拦截并提示
 * - 已读到配置且启用：放行
 * - 尚未读到配置：放行到页面，由页面等待同步初始化后读取配置再决定显示/退出
 */
async function ensureAnnualReportEnabled() {
  const { useSyncStore } = await import('@/stores/sync')
  const { isAnnualReportEnabled } = await import('@/services/annualReportConfigService')
  const syncStore = useSyncStore()
  if (!syncStore.annualReportConfigLoaded) return
  if (isAnnualReportEnabled(syncStore.annualReportConfig)) return
  const { showGlobalToast } = await import('@/utils/globalToast')
  const { default: i18n } = await import('@/locales')
  showGlobalToast(i18n.global.t('annual.disabledToast'))
  return '/leaderboard/characters'
}

/** 米游铺功能总开关关闭时拦截相关路由；开启时返回 undefined 放行（不能 return false，会取消导航） */
async function ensureMihoyoFeaturesEnabled() {
  const { useMihoyoFeaturesStore } = await import('@/stores/mihoyoFeatures')
  const store = useMihoyoFeaturesStore()
  if (store.enabled) return
  const { showGlobalToast } = await import('@/utils/globalToast')
  const { default: i18n } = await import('@/locales')
  showGlobalToast(i18n.global.t('toast.mihoyoFeaturesDisabled'))
  return '/home'
}
