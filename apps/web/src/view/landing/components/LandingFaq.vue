<template>
  <section id="faq" class="landing-block" tabindex="-1">
    <div class="landing-wrap">
      <div class="landing-heading">
        <h2>{{ t('landing.faq.title') }}</h2>
        <a class="landing-link" href="/helpCenter" @click="actions.leaveByLink"
          >{{ t('landing.faq.more')
          }}<SvgIcon class="landing-link__arrow" :src="icon.arrow_right" size="18" aria-hidden="true"
        /></a>
      </div>
      <dl class="landing-faq">
        <div v-for="(src, key) in QUESTIONS" :key="key">
          <dt
            ><SvgIcon class="landing-faq__icon" :src="src" size="24" aria-hidden="true" />{{
              t(`landing.faq.${key}.q`)
            }}</dt
          >
          <dd>{{ t(`landing.faq.${key}.a`) }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useLandingActions } from '../landingActions.ts';

  const { t } = useI18n();
  const actions = useLandingActions();
  const QUESTIONS = {
    import: icon.bookmarkManage.importExport,
    archive: icon.contextMenu.archive,
    storage: icon.infrastructure.storage,
    export: icon.toolbox.download,
    privacy: icon.settings.privacy,
    share: icon.cloudSpace.share,
  };
</script>
