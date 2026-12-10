<script setup lang="ts">
import { computed } from 'vue'
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Trash2 } from 'lucide-vue-next'
import CallLogButton from './CallLogButton.vue'
import { callTypeLabel } from './translation-log'
import type { CallRecord } from './translation-log'

const props = defineProps<{ calls: CallRecord[]; canCall: (record: CallRecord) => boolean }>()
const emit = defineEmits<{ open: [record: CallRecord]; call: [record: CallRecord]; remove: [record: CallRecord] }>()
const logCount = computed(() => props.calls.filter((call) => call.hasTranscript).length)
</script>

<template>
  <section class="call-history-view" aria-labelledby="call-history-title">
    <header class="page-heading-row">
      <div><h1 id="call-history-title">Call history</h1><p class="page-subtitle">See recent voice calls and saved translation logs.</p></div>
    </header>
    <div class="panel call-history-panel">
      <div class="section-heading">
        <div><h2>All calls</h2><p>{{ calls.length }} {{ calls.length === 1 ? 'call' : 'calls' }} · {{ logCount }}
          {{ logCount === 1 ? 'translation log' : 'translation logs' }}</p></div>
      </div>
      <p v-if="!calls.length" class="empty-inline">No call activity yet. Calls you make will appear here.</p>
      <div v-for="record in calls" :key="record.id" class="request-row history-request-row">
        <span :class="['avatar', 'avatar-medium', `avatar-${record.color}`]">
          <img v-if="record.avatarData" :src="record.avatarData" alt="" />
          <span v-else>{{ record.initials }}</span>
        </span>
        <div class="person-main">
          <strong>{{ record.name }}</strong><small>{{ record.flag }} {{ record.country }} · {{ record.date }} · {{ record.duration }}</small>
        </div>
        <div :class="['call-status', `call-${record.status}`]">
          <PhoneIncoming v-if="record.status === 'incoming'" :size="14" aria-hidden="true" />
          <PhoneOutgoing v-else-if="record.status === 'outgoing'" :size="14" aria-hidden="true" />
          <PhoneMissed v-else :size="14" aria-hidden="true" />
          <span>{{ callTypeLabel(record.status) }}</span>
        </div>
        <div class="request-actions history-actions">
          <CallLogButton v-if="record.hasTranscript" :contact="record.name" @open="emit('open', record)" />
          <span v-else class="translation-log-unavailable">{{ record.status === 'missed' ? 'No transcript' : 'No subtitles' }}</span>
          <button class="icon-button small-button" type="button" :disabled="!canCall(record)" :aria-label="`Call ${record.name}`" @click="emit('call', record)">
            <Phone :size="16" aria-hidden="true" />
          </button>
          <button class="icon-button small-button" type="button" :aria-label="`Delete call with ${record.name}`" @click="emit('remove', record)">
            <Trash2 :size="15" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
