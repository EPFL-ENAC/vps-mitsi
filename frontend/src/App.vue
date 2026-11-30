<template>
    <router-view />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useSurveyDataStore } from 'src/stores/surveyData';

const surveyData = useSurveyDataStore();

surveyData.loadFromStorage();

onMounted(() => {
    window.addEventListener('pagehide', surveyData.autosave);
});

onBeforeUnmount(() => {
    window.removeEventListener('pagehide', surveyData.autosave);
});
</script>
