import { supabaseRequest } from './supabase'

const ALL_USERS_EXCEPT = 'neq.00000000-0000-0000-0000-000000000000'

/**
 * 读取年度报告云端配置（sync_manifest.annual_report_config）。
 * 返回 null 表示未配置：客户端默认关闭年度报告（不显示入口）。
 */
export async function loadAnnualReportConfig() {
  const data = await supabaseRequest('/rest/v1/sync_manifest', {
    params: { select: 'annual_report_config', limit: 1 }
  })
  if (Array.isArray(data) && data.length > 0 && data[0].annual_report_config) {
    return data[0].annual_report_config
  }
  return null
}

/** 保存年度报告配置到所有用户的 sync_manifest 行（客户端从 manifest 缓存读取） */
export async function saveAnnualReportConfig(config) {
  await supabaseRequest('/rest/v1/sync_manifest', {
    method: 'PATCH',
    body: { annual_report_config: config },
    params: { user_id: ALL_USERS_EXCEPT }
  })
}

/** 清除配置，客户端恢复默认（关闭年度报告，不显示入口） */
export async function clearAnnualReportConfig() {
  await supabaseRequest('/rest/v1/sync_manifest', {
    method: 'PATCH',
    body: { annual_report_config: null },
    params: { user_id: ALL_USERS_EXCEPT }
  })
}
