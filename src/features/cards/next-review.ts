import type { NextReview } from '@/domain/review-queue';

export const cardsLabel = (count: number) => (count === 1 ? '1 card' : `${count} cards`);

export const nextReviewWhen = ({ inDays }: NextReview) => (inDays === 1 ? 'amanhã' : `em ${inDays} dias`);
