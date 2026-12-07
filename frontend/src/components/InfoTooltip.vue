<template>
    <q-icon
        :name="symRoundedInfo"
        size="16px"
        class="q-ml-xs text-grey-7 cursor-pointer"
        aria-hidden="true"
    >
        <q-tooltip>{{ text }}</q-tooltip>
    </q-icon>
</template>

<script setup lang="ts">
import { symRoundedInfo } from '@quasar/extras/material-symbols-rounded';

defineProps<{ text: string }>();
</script>
