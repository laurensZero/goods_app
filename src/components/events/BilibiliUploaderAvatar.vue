<!--
  B 站创作者头像。
  走 LazyCachedImage 的缓存/Referer 策略：B 站图片 CDN 对外站 Referer 直接 403，
  缓存管线会用 no-referrer 拉取并落盘，比裸 <img> 在 WebView 里更稳。
  加载失败时退回昵称首字，避免在圆形头像位里出现破图图标。
-->
<template>
  <LazyCachedImage
    v-if="resolvedSrc && !failed"
    v-bind="attrs"
    :src="resolvedSrc"
    :alt="name"
    :fallback-enabled="false"
    :skeleton-enabled="false"
    :image-attrs="{ class: 'bilibili-avatar__img' }"
    @error="failed = true"
  />
  <span v-else v-bind="attrs" class="bilibili-avatar__fallback">{{ fallbackText }}</span>
</template>

<script setup>
import { computed, ref, useAttrs, watch } from 'vue'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'

defineOptions({ inheritAttrs: false })

const attrs = useAttrs()

const props = defineProps({
  src: { type: String, default: '' },
  name: { type: String, default: '' }
})

const failed = ref(false)
const resolvedSrc = computed(() => String(props.src || '').trim())
const fallbackText = computed(() => String(props.name || '').trim().charAt(0) || '?')

watch(resolvedSrc, () => {
  failed.value = false
})
</script>

<style scoped>
.bilibili-avatar__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}

.bilibili-avatar__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: inherit;
  color: inherit;
  font-weight: 700;
}
</style>
