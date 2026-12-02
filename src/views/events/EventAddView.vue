<template>
  <div
    class="page event-add-page"
    :class="{ 'event-add-page--navigating': isNavigatingToPicker, 'event-add-page--restoring': !pageDisplayReady }"
  >
    <main class="page-body">
      <NavBar :title="isEdit ? t('events.addEdit.editTitle') : t('events.addEdit.addTitle')" show-back @back="handleBack" />
      <form class="editor-form" @submit.prevent="handleSubmit">
        <section class="editor-shell">
          <aside class="preview-column">
            <div class="preview-stage">
              <div class="preview-stage__glow" />
              <div class="preview-card" :class="{ 'preview-card--empty': !form.coverImage }">
                <LazyCachedImage
                  v-if="form.coverImage"
                  :src="form.coverImage"
                  :alt="form.name || t('events.addEdit.eventCover')"
                  :lazy="false"
                  :image-attrs="{ class: 'preview-card__image' }"
                />
                <span v-else class="preview-card__fallback">{{ form.name?.trim().charAt(0).toUpperCase() || t('goods.heroFallbackEvent') }}</span>
              </div>

              <article class="preview-copy-card">
                <p class="preview-copy-card__label">{{ isEdit ? t('events.addEdit.editLabel') : t('events.addEdit.newLabel') }}</p>
                <h1 class="preview-copy-card__title">{{ heroTitle }}</h1>
                <p class="preview-copy-card__desc">{{ t('events.addEdit.heroDesc') }}</p>
              </article>
            </div>
          </aside>

            <section class="form-column">
              <section class="hero-panel">
                <article class="hero-panel__card">
                  <p class="hero-panel__label">{{ isEdit ? t('events.addEdit.editLabel') : t('events.addEdit.newLabel') }}</p>
                  <h2 class="hero-panel__title">{{ heroTitle }}</h2>
                  <div class="hero-panel__metrics">
                    <div class="metric-box">
                      <span class="metric-box__label">{{ t('events.addEdit.linkedGoodsCount') }}</span>
                      <strong class="metric-box__value">{{ linkedGoodsList.length }}</strong>
                    </div>
                  <div class="metric-box">
                    <span class="metric-box__label">{{ t('events.addEdit.eventPhotos') }}</span>
                    <strong class="metric-box__value">{{ form.photos.length }}</strong>
                  </div>
                  <div v-if="form.type === 'concert'" class="metric-box">
                    <span class="metric-box__label">{{ t('events.addEdit.tracks') }}</span>
                    <strong class="metric-box__value">{{ form.tracks.length }}</strong>
                  </div>
                  </div>
                </article>
              </section>

              <section class="form-section form-section--tabs">
                <FormTabNav v-model="activeTab" :tabs="tabItems" class="form-tab-nav" />

                <div class="form-tab-content">
                  <section v-show="activeTab === 'basic'" class="tab-panel">
                    <div class="section-head">
                      <p class="section-label">Basics</p>
                      <h2 class="section-title">{{ t('events.addEdit.basicInfo') }}</h2>
                    </div>

                    <div class="field-card">
                      <div class="field-grid">
                        <label class="field field--full field--tablet-half" :class="{ 'field--error': nameError }">
                          <span class="field-label">{{ t('events.addEdit.eventName') }} <span class="required">*</span></span>
                          <input
                            v-model="form.name"
                            ref="nameInputRef"
                            type="text"
                            :placeholder="t('events.addEdit.eventNamePlaceholder')"
                            required
                            :aria-invalid="Boolean(nameError)"
                            @input="syncField('name', $event)"
                            @blur="syncField('name', $event)"
                            @change="syncField('name', $event)"
                            @compositionend="syncField('name', $event)"
                            @paste="syncFieldLater('name', $event)"
                          />
                          <span v-if="nameError" class="field-error">{{ nameError }}</span>
                        </label>

                        <div class="field field--half">
                          <span class="field-label">{{ t('events.addEdit.eventType') }}</span>
                          <AppSelect v-model="form.type" :options="typeOptions" :placeholder="t('events.addEdit.eventTypePlaceholder')" />
                          <button class="field-add-btn" type="button" @click="toggleQuickCreateType">
                            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path d="M8 3V13" />
                              <path d="M3 8H13" />
                            </svg>
                            {{ t('events.addEdit.newType') }}
                          </button>
                          <QuickPresetCreator
                            v-if="quickTypeCreate"
                            :show="quickTypeCreate"
                            v-model="quickTypeName"
                            :placeholder="t('events.addEdit.newTypePlaceholder')"
                            :maxlength="20"
                            :submit-text="t('events.addEdit.newTypeSubmit')"
                            @cancel="closeQuickCreateType"
                            @submit="submitQuickType"
                          />
                        </div>

                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.customTags') }}</span>
                          <TagInput v-model="form.tags" :placeholder="t('events.addEdit.customTagsPlaceholder')" />
                        </div>

                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.eventCover') }}</span>
                          <button type="button" class="media-picker" @click="pickCoverImage">
                            <div class="media-picker__preview" :class="{ 'media-picker__preview--empty': !form.coverImage }">
                              <LazyCachedImage
                                v-if="form.coverImage"
                                :src="form.coverImage"
                                :alt="t('events.addEdit.eventCover')"
                                :lazy="false"
                                :thumb-max-size="PHOTO_THUMB_MAX_SIZE"
                                :image-attrs="{ class: 'media-picker__preview-img' }"
                              />
                              <span v-else>{{ t('events.addEdit.eventCover') }}</span>
                            </div>
                            <div class="media-picker__copy">
                              <strong>{{ form.coverImage ? t('events.addEdit.changeCover') : t('events.addEdit.selectCover') }}</strong>
                              <span>{{ t('events.addEdit.coverHint') }}</span>
                            </div>
                          </button>
                        </div>

                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.coverImportLabel') }}</span>
                          <div class="cover-import">
                            <input
                              v-model="coverShareInput"
                              type="text"
                              class="cover-import__input"
                              :placeholder="t('events.addEdit.coverImportPlaceholder')"
                              @keydown.enter.prevent="parseShareCover"
                            />
                            <button type="button" class="cover-import__btn" :disabled="coverImporting" @click="parseShareCover">
                              <span v-if="coverImporting" class="field-city-tag__spinner" aria-hidden="true" />
                              {{ coverImporting ? t('events.addEdit.coverImportParsing') : t('events.addEdit.coverImportAction') }}
                            </button>
                          </div>
                          <span class="field-hint">{{ t('events.addEdit.coverImportHint') }}</span>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section v-show="activeTab === 'schedule'" class="tab-panel">
                    <div class="section-head">
                      <p class="section-label">Schedule</p>
                      <h2 class="section-title">{{ t('events.addEdit.timeAndLocation') }}</h2>
                    </div>

                    <div class="field-card">
                      <div class="field-grid">
                        <label class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.eventDate') }}</span>
                          <button class="date-field" type="button" @click="openEventDateSheet">
                            <span :class="{ 'date-field__value--placeholder': !eventDateDisplay }">
                              {{ eventDateDisplay || t('events.addEdit.selectDate') }}
                            </span>
                            <svg class="date-field__icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <rect x="3" y="5" width="18" height="16" rx="3" />
                              <path d="M8 3V7" />
                              <path d="M16 3V7" />
                              <path d="M3 10H21" />
                            </svg>
                          </button>
                          <span class="field-hint">{{ t('events.addEdit.eventDateHint') }}</span>
                        </label>

                        <label class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.location') }}</span>
                          <input
                            v-model="form.location"
                            type="text"
                            :placeholder="t('events.addEdit.locationPlaceholder')"
                            :disabled="disableLocationInput"
                            :class="{ 'day-ticket-input--auto': disableLocationInput }"
                            @input="syncField('location', $event)"
                            @blur="onLocationBlur"
                            @change="syncField('location', $event)"
                            @compositionend="syncField('location', $event)"
                            @paste="syncFieldLater('location', $event)"
                          />
                          <span v-if="disableLocationInput" class="field-hint">{{ t('events.addEdit.dayLocationAutoMain') }}</span>
                          <span v-if="cityDetected && !disableLocationInput" class="field-city-tag">
                            <span v-if="cityDetecting" class="field-city-tag__spinner" aria-hidden="true" />
                            <template v-if="!cityDetecting">
                              {{ t('events.addEdit.cityDetected', { city: cityDetected }) }}
                              <button
                                type="button"
                                class="field-city-tag__clear"
                                :aria-label="t('events.addEdit.clearCity')"
                                @click="clearCity"
                              >
                                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path d="M6 6L18 18" />
                                  <path d="M18 6L6 18" />
                                </svg>
                              </button>
                            </template>
                          </span>
                        </label>

                        <div v-if="dayCount >= 2" class="field field--full day-ticket-block">
                          <button class="day-ticket-toggle" type="button" @click="toggleDayLocationPanel">
                            <span class="day-ticket-toggle__copy">
                              <span class="day-ticket-toggle__title">{{ dayLocationToggleTitle }}</span>
                              <span class="day-ticket-toggle__desc">{{ dayLocationToggleDesc }}</span>
                            </span>
                            <svg class="day-ticket-toggle__arrow" :class="{ 'day-ticket-toggle__arrow--open': showDayLocationInput }" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M7 10L12 15L17 10" />
                            </svg>
                          </button>

                          <div v-if="showDayLocationInput" class="day-ticket-panel">
                            <div class="day-ticket-inline-actions">
                              <span class="day-ticket-inline-actions__label">{{ t('events.addEdit.dayLocationDetail') }}</span>
                              <button class="day-ticket-clear-btn" type="button" @click="clearDayLocationList">{{ t('common.clear') }}</button>
                            </div>
                            <article v-for="(date, index) in form.dates" :key="`day-location-${date}`" class="day-ticket-row">
                              <span class="day-ticket-row__date">{{ t('events.addEdit.dayTicketDate', { index: index + 1, date }) }}</span>
                              <div class="day-location-row__grid">
                                <label class="field">
                                  <span class="field-label">{{ t('events.addEdit.dayLocationIndex', { index: index + 1 }) }}</span>
                                  <input
                                    v-model="form.dayLocations[index].location"
                                    type="text"
                                    :placeholder="t('events.addEdit.dayLocationPlaceholder')"
                                    @blur="onDayLocationBlur(index)"
                                  />
                                  <span v-if="dayLocationCityAt(index)" class="field-city-tag">
                                    <span v-if="dayLocationDetecting[index]" class="field-city-tag__spinner" aria-hidden="true" />
                                    <template v-if="!dayLocationDetecting[index]">
                                      {{ t('events.addEdit.cityDetected', { city: dayLocationCityAt(index) }) }}
                                      <button
                                        type="button"
                                        class="field-city-tag__clear"
                                        :aria-label="t('events.addEdit.clearCity')"
                                        @click="clearDayLocationCity(index)"
                                      >
                                        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                          <path d="M6 6L18 18" />
                                          <path d="M18 6L6 18" />
                                        </svg>
                                      </button>
                                    </template>
                                  </span>
                                </label>
                              </div>
                            </article>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section v-show="activeTab === 'ticket'" class="tab-panel">
                    <div class="section-head">
                      <p class="section-label">Ticket & Goods</p>
                      <h2 class="section-title">{{ t('events.addEdit.ticketAndGoods') }}</h2>
                    </div>

                    <div class="field-card">
                      <div class="field-grid">
                        <label class="field field--half" :class="{ 'field--error': ticketPriceError }">
                          <span class="field-label">{{ t('events.addEdit.ticketPrice') }}</span>
                          <input
                            v-model="form.ticketPrice"
                            ref="ticketPriceInputRef"
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0.00"
                            :disabled="disableTicketPriceInput"
                            :class="{ 'day-ticket-input--auto': disableTicketPriceInput }"
                            :aria-invalid="Boolean(ticketPriceError)"
                          />
                          <span v-if="disableTicketPriceInput" class="field-hint">{{ t('events.addEdit.dayTicketAutoTotal') }}</span>
                          <span v-if="ticketPriceError" class="field-error">{{ ticketPriceError }}</span>
                        </label>

                        <div v-if="dayCount >= 2" class="field field--full day-ticket-block">
                          <button class="day-ticket-toggle" type="button" @click="toggleDayTicketPanel">
                            <span class="day-ticket-toggle__copy">
                              <span class="day-ticket-toggle__title">{{ dayTicketToggleTitle }}</span>
                              <span class="day-ticket-toggle__desc">{{ dayTicketToggleDesc }}</span>
                            </span>
                            <svg class="day-ticket-toggle__arrow" :class="{ 'day-ticket-toggle__arrow--open': showDayTicketInput }" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M7 10L12 15L17 10" />
                            </svg>
                          </button>

                          <div v-if="showDayTicketInput" ref="dayTicketPanelRef" class="day-ticket-panel">
                            <div class="day-ticket-inline-actions">
                              <span class="day-ticket-inline-actions__label">{{ t('events.addEdit.dayTicketDetail') }}</span>
                              <button class="day-ticket-clear-btn" type="button" @click="clearDayTicketList">{{ t('common.clear') }}</button>
                            </div>
                            <article v-for="index in dayCount" :key="`day-ticket-${index}`" class="day-ticket-row">
                              <span class="day-ticket-row__date">{{ t('events.addEdit.dayTicketDate', { index, date: dayDateAt(index - 1) }) }}</span>
                              <div class="day-ticket-row__grid">
                                <label class="field" :class="{ 'field--error': dayTicketValidation[index - 1] }">
                                  <span class="field-label">{{ t('events.addEdit.dayTicketPrice', { index }) }}</span>
                                  <input
                                    v-model="form.dayTicketList[index - 1].price"
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="0.00"
                                    :aria-invalid="Boolean(dayTicketValidation[index - 1])"
                                  />
                                  <span v-if="dayTicketValidation[index - 1]" class="field-error">{{ dayTicketValidation[index - 1] }}</span>
                                </label>
                                <label class="field">
                                  <span class="field-label">{{ t('events.addEdit.dayTicketType', { index }) }}</span>
                                  <input
                                    v-model="form.dayTicketList[index - 1].ticketType"
                                    type="text"
                                    :placeholder="t('events.addEdit.ticketTypePlaceholder')"
                                  />
                                </label>
                              </div>
                            </article>
                          </div>
                        </div>

                        <div class="field field--full expense-section">
                          <div class="expense-section__head">
                            <div>
                              <span class="field-label">{{ t('events.addEdit.otherExpenses') }}</span>
                              <p class="expense-section__hint">{{ t('events.addEdit.otherExpensesHint') }}</p>
                            </div>
                            <button type="button" class="outline-action outline-action--compact" @click="addOtherExpense">
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="M12 5V19" />
                                <path d="M5 12H19" />
                              </svg>
                              <span>{{ t('events.addEdit.addExpense') }}</span>
                            </button>
                          </div>

                          <div v-if="form.otherExpenses.length > 0" class="expense-list">
                            <article v-for="(expense, index) in form.otherExpenses" :key="expense.id || index" class="expense-item">
                              <div class="expense-item__grid">
                                <label class="field field--half" :class="{ 'field--error': otherExpenseValidation[index]?.nameError }">
                                  <span class="field-label">{{ t('events.addEdit.expenseName') }}</span>
                                  <input
                                    :value="expense.name"
                                    type="text"
                                    :placeholder="t('events.addEdit.expenseNamePlaceholder')"
                                    @input="updateOtherExpenseField(index, 'name', $event)"
                                  />
                                  <span v-if="otherExpenseValidation[index]?.nameError" class="field-error">{{ otherExpenseValidation[index].nameError }}</span>
                                </label>

                                <label class="field field--half" :class="{ 'field--error': otherExpenseValidation[index]?.amountError }">
                                  <span class="field-label">{{ t('events.addEdit.expenseAmount') }}</span>
                                  <input
                                    :value="expense.amount"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    placeholder="0.00"
                                    @input="updateOtherExpenseField(index, 'amount', $event)"
                                  />
                                  <span v-if="otherExpenseValidation[index]?.amountError" class="field-error">{{ otherExpenseValidation[index].amountError }}</span>
                                </label>
                              </div>

                              <button type="button" class="expense-item__remove" @click="removeOtherExpense(index)">{{ t('events.addEdit.deleteExpense') }}</button>
                            </article>
                          </div>
                          <p v-else class="expense-section__empty">{{ t('events.addEdit.otherExpensesEmpty') }}</p>
                        </div>

                        <label v-if="form.type === 'exhibition'" class="field field--half">
                          <span class="field-label">{{ t('events.addEdit.ticketType') }}</span>
                          <input
                            v-model="form.ticketType"
                            type="text"
                            :placeholder="t('events.addEdit.ticketTypePlaceholder')"
                            @input="syncField('ticketType', $event)"
                            @blur="syncField('ticketType', $event)"
                            @change="syncField('ticketType', $event)"
                            @compositionend="syncField('ticketType', $event)"
                            @paste="syncFieldLater('ticketType', $event)"
                          />
                        </label>

                        <label v-if="form.type === 'concert'" class="field field--half">
                          <span class="field-label">{{ t('events.addEdit.seat') }}</span>
                          <input
                            v-model="form.seatInfo"
                            type="text"
                            :placeholder="t('events.addEdit.seatPlaceholder')"
                            @input="syncField('seatInfo', $event)"
                            @blur="syncField('seatInfo', $event)"
                            @change="syncField('seatInfo', $event)"
                            @compositionend="syncField('seatInfo', $event)"
                            @paste="syncFieldLater('seatInfo', $event)"
                          />
                        </label>

                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.linkedGoods') }}</span>

                          <div v-if="linkedGoodsList.length > 0" class="linked-goods">
                            <div v-for="goods in linkedGoodsList" :key="goods.id" class="linked-goods__item">
                              <LazyCachedImage
                                v-if="goods.coverImage"
                                :src="goods.coverImage"
                                :alt="goods.name"
                                :thumb-max-size="PHOTO_THUMB_MAX_SIZE"
                                class="linked-goods__thumb"
                              />
                              <div v-else class="linked-goods__thumb linked-goods__thumb--empty">{{ goods.name?.charAt(0) || t('goods.heroFallbackGoods') }}</div>
                              <span class="linked-goods__name">{{ goods.name }}</span>
                              <button type="button" class="linked-goods__remove" @click="removeLinkedGoods(goods.id)">×</button>
                            </div>
                          </div>

                          <button type="button" class="outline-action" @click="openGoodsPicker">
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M12 5V19" />
                              <path d="M5 12H19" />
                            </svg>
                            <span>{{ linkedGoodsList.length > 0 ? t('events.addEdit.continueAddGoods') : t('events.addEdit.selectGoods') }}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section v-show="activeTab === 'gallery'" class="tab-panel">
                    <div class="section-head">
                      <p class="section-label">Gallery & Notes</p>
                      <h2 class="section-title">{{ t('events.addEdit.photosAndNotes') }}</h2>
                    </div>

                    <div class="field-card">
                      <div class="field-grid">
                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.eventPhotosLabel') }}</span>
                          <div class="photo-upload-grid">
                            <button type="button" class="photo-upload__add" @click="pickPhoto">
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path d="M12 5V19" />
                                <path d="M5 12H19" />
                              </svg>
                            </button>

                            <div v-for="(photo, index) in form.photos" :key="photo.id || index" class="photo-upload__item">
                              <LazyCachedImage
                                :src="photo.uri"
                                :alt="photo.caption || `${t('events.addEdit.eventPhotosLabel')} ${index + 1}`"
                                :thumb-max-size="PHOTO_THUMB_MAX_SIZE"
                                :image-attrs="{ class: 'photo-upload__img' }"
                              />
                              <button type="button" class="photo-upload__remove" @click="removePhoto(index)">×</button>
                            </div>
                          </div>
                        </div>

                        <label class="field field--full field--textarea">
                          <span class="field-label">{{ t('events.addEdit.notes') }}</span>
                          <textarea
                            v-model="form.description"
                            ref="descInputRef"
                            rows="5"
                            :placeholder="t('events.addEdit.notesPlaceholder')"
                            @input="syncField('description', $event)"
                            @blur="syncField('description', $event)"
                            @change="syncField('description', $event)"
                            @compositionend="syncField('description', $event)"
                            @paste="syncFieldLater('description', $event)"
                          ></textarea>
                          <MarkdownPreviewCard :content="form.description" :title="t('import.livePreview')" />
                        </label>

                        <div class="field field--full">
                          <span class="field-label">{{ t('events.addEdit.uploaders') }}</span>
                          <div v-if="form.bilibiliUploaders.length > 0" class="linked-goods uploader-list">
                            <div
                              v-for="uploader in form.bilibiliUploaders"
                              :key="uploader.mid"
                              class="linked-goods__item uploader-list__item"
                            >
                              <img
                                v-if="uploader.avatar"
                                class="linked-goods__thumb linked-goods__thumb--round"
                                :src="uploader.avatar"
                                :alt="uploaderDisplayName(uploader)"
                                referrerpolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                              />
                              <span v-else class="linked-goods__thumb linked-goods__thumb--round linked-goods__thumb--fallback">
                                {{ uploaderDisplayName(uploader).charAt(0) }}
                              </span>
                              <span class="linked-goods__name uploader-list__name">
                                {{ uploaderDisplayName(uploader) }}
                                <span class="uploader-list__uid">UID {{ uploader.mid }}</span>
                              </span>
                              <button
                                type="button"
                                class="linked-goods__remove"
                                :aria-label="t('events.addEdit.removeUploader')"
                                @click="removeUploader(uploader.mid)"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <button type="button" class="outline-action" @click="showUploaderSheet = true">
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M12 5V19" />
                              <path d="M5 12H19" />
                            </svg>
                            <span>{{ form.bilibiliUploaders.length > 0 ? t('events.addEdit.continueAddUploader') : t('events.addEdit.addUploader') }}</span>
                          </button>
                          <span class="field-hint">{{ t('events.addEdit.uploadersHint') }}</span>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section v-if="showsTracks" v-show="activeTab === 'music'" class="tab-panel">
                    <div class="section-head">
                      <p class="section-label">Setlist</p>
                      <h2 class="section-title">{{ form.type === 'concert' ? t('events.addEdit.concertSetlist') : t('events.addEdit.tracks') }}</h2>
                    </div>

                    <div class="field-card">
                      <EventTrackEditor v-model="form.tracks" />
                    </div>
                  </section>
                </div>
              </section>
            </section>
        </section>
      </form>
    </main>

    <Teleport to="body">
      <div class="float-footer">
        <button class="btn-primary btn-float" type="button" @pointerdown="flushActiveInput" @click="handleSubmit">{{ isEdit ? t('events.addEdit.saveEdit') : t('events.addEdit.saveNew') }}</button>
      </div>
    </Teleport>

    <EventDateSheet
      v-model="showEventDateSheet"
      :dates="form.dates"
      @confirm="onEventDateConfirm"
    />

    <EventBilibiliUploaderSheet
      v-model="showUploaderSheet"
      :selected="form.bilibiliUploaders"
      @select="addUploader"
    />

    <QuickImageEditorDialog
      v-model:show="showCoverEditor"
      :source-file="coverEditorSource"
      :aspect-ratio="4 / 4.6"
      simple-mode
      @save="onCoverEditorSave"
    />

    <DangerConfirmDialog
      v-model:show="showLeaveConfirm"
      :title="t('common.unsavedLeaveTitle')"
      :description="t('common.unsavedLeaveDesc')"
      :confirm-text="t('common.unsavedLeaveConfirm')"
      @confirm="confirmDiscardLeave"
      @cancel="cancelLeaveConfirm"
    />

  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeMount, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { runWithRouteTransition } from '@/utils/routeTransition'
import {
  pickLinkedLocalImages,
  readLocalImageAsDataUrl,
  saveLocalImage,
  extractManagedLocalImagePath,
  deleteManagedLocalImages
} from '@/utils/image/localImage'
import { commitActiveInput, flushActiveInput } from '@/utils/commitActiveInput'

// ...
import { useEventsStore } from '@/stores/events'
import { useGoodsStore } from '@/stores/goods'
import { usePresetsStore } from '@/stores/presets'
import { resolveEventTypeLabel, typeShowsTracks } from '@/constants/eventTypes'
import { readEventLinkedGoodsPickerResult } from '@/utils/events/eventLinkedGoodsPicker'
import { syncFieldValue, syncFieldValueNextFrame } from '@/utils/sync/fieldValue'
import { validateName as validateTextName, validatePrice as validateNumericPrice } from '@/utils/validate'
import { getDayDate, normalizeDayTicketPrice, parseDayCount } from '@/utils/events/dayTickets'
import { formatEventDateDisplay, resolveEventDates } from '@/utils/events/eventDates'
import { useTabletViewport } from '@/composables/viewport/useTabletViewport'
import { geocodeAddressToCity, combineCityDistrict } from '@/utils/events/geocodeCity'
import { parseEventCoverFromShareText } from '@/utils/events/eventCoverImport'
import { consumeImportPrefill, buildImportFormPatch } from '@/utils/events/eventImportPrefill'
import { showGlobalToast } from '@/utils/globalToast'
import NavBar from '@/components/common/NavBar.vue'
import EventDateSheet from '@/components/events/EventDateSheet.vue'
import EventBilibiliUploaderSheet from '@/components/events/EventBilibiliUploaderSheet.vue'
import AppSelect from '@/components/common/AppSelect.vue'
import TagInput from '@/components/common/TagInput.vue'
import DangerConfirmDialog from '@/components/common/DangerConfirmDialog.vue'
import { useUnsavedLeaveGuard } from '@/composables/useUnsavedLeaveGuard'
import EventTrackEditor from '@/components/events/EventTrackEditor.vue'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'
import { PHOTO_THUMB_MAX_SIZE } from '@/components/events/EventPhotoGrid.vue'
import FormTabNav from '@/components/goods/FormTabNav.vue'
import MarkdownPreviewCard from '@/components/common/MarkdownPreviewCard.vue'
import { scrollToTopAnimated } from '@/utils/scrollToTopAnimated'
import { resizeTextarea } from '@/utils/textarea'
import QuickImageEditorDialog from '@/components/image/QuickImageEditorDialog.vue'
import QuickPresetCreator from '@/components/preset/QuickPresetCreator.vue'
import { cacheBilibiliUploaderProfile, mergeBilibiliUploaderProfile } from '@/utils/bilibili/profileCache'

defineOptions({ name: 'EventAddView' })

const { t } = useI18n()

const props = defineProps({
  id: { type: String, default: '' }
})

const router = useRouter()
const route = useRoute()
const eventsStore = useEventsStore()
const goodsStore = useGoodsStore()
const presets = usePresetsStore()

const typeOptions = computed(() => [
  { label: resolveEventTypeLabel('exhibition', t), value: 'exhibition' },
  { label: resolveEventTypeLabel('concert', t), value: 'concert' },
  ...presets.eventTypes.map((item) => ({ label: item.name, value: item.name })),
  { label: resolveEventTypeLabel('other', t), value: 'other' }
])

const showsTracks = computed(() => typeShowsTracks(form.type, presets.eventTypes))

const quickTypeCreate = ref(false)
const quickTypeName = ref('')

function toggleQuickCreateType() {
  quickTypeCreate.value = !quickTypeCreate.value
  if (!quickTypeCreate.value) quickTypeName.value = ''
}

function closeQuickCreateType() {
  quickTypeCreate.value = false
  quickTypeName.value = ''
}

async function submitQuickType() {
  await commitActiveInput()
  const name = String(quickTypeName.value || '').trim()
  if (!name) return
  if (await presets.addEventType(name)) {
    form.type = name
    closeQuickCreateType()
  }
}

const EVENT_ADD_SCROLL_LOCK_CLASS = 'event-add-scroll-lock'
const EVENT_ADD_DRAFT_KEY = 'goods-app:event-add-draft'
const EVENT_ADD_RETURN_TAB_KEY = 'goods-app:event-add-return-tab'

function syncEventAddScrollLock(active) {
  document.documentElement.classList.toggle(EVENT_ADD_SCROLL_LOCK_CLASS, active)
  document.body.classList.toggle(EVENT_ADD_SCROLL_LOCK_CLASS, active)
}

const form = reactive({
  name: '',
  type: '',
  dates: [],
  location: '',
  city: '',
  latitude: '',
  longitude: '',
  description: '',
  coverImage: '',
  photos: [],
  tracks: [],
  ticketPrice: '',
  ticketType: '',
  seatInfo: '',
  dayTicketList: [],
  dayLocations: [],
  otherExpenses: [],
  linkedGoodsIds: [],
  tags: [],
  bilibiliUploaders: []
})

const formBaseline = ref('')
const formBaselineReady = ref(false)

function serializeEventFormSnapshot() {
  return JSON.stringify({
    name: form.name,
    type: form.type,
    dates: form.dates,
    location: form.location,
    city: form.city,
    latitude: form.latitude,
    longitude: form.longitude,
    description: form.description,
    coverImage: form.coverImage,
    photos: form.photos,
    tracks: form.tracks,
    ticketPrice: form.ticketPrice,
    ticketType: form.ticketType,
    seatInfo: form.seatInfo,
    dayTicketList: form.dayTicketList,
    dayLocations: form.dayLocations,
    otherExpenses: form.otherExpenses,
    linkedGoodsIds: form.linkedGoodsIds,
    tags: form.tags,
    bilibiliUploaders: form.bilibiliUploaders
  })
}

function captureEventFormBaseline() {
  formBaseline.value = serializeEventFormSnapshot()
  formBaselineReady.value = true
}

const hasUnsavedChanges = computed(() => {
  if (!formBaselineReady.value) return false
  return serializeEventFormSnapshot() !== formBaseline.value
})

const {
  showLeaveConfirm,
  requestLeave,
  markLeaveAllowed,
  confirmDiscard: confirmDiscardLeave,
  cancelLeaveConfirm
} = useUnsavedLeaveGuard({
  isDirty: hasUnsavedChanges,
  allowRoute: (to) => to?.name === 'event-link-goods'
})

function handleBack() {
  requestLeave()
}

const isEdit = computed(() => !!props.id || !!route.params.id)
const editId = computed(() => props.id || route.params.id)
const heroTitle = computed(() => {
  if (form.name) return form.name
  return isEdit.value ? t('events.addEdit.editHeroTitle') : t('events.addEdit.newHeroTitle')
})

const nameError = ref('')
const nameInputRef = ref(null)
const ticketPriceError = ref('')
const ticketPriceInputRef = ref(null)
const descInputRef = ref(null)

function resizeDescription() {
  const el = descInputRef.value
  if (!el || el.offsetParent === null) return
  resizeTextarea(el)
}

watch(
  () => form.description,
  async () => {
    await nextTick()
    resizeDescription()
  },
  { immediate: true }
)

const cityDetecting = ref(false)
const cityDetected = ref('')
const isNavigatingToPicker = ref(false)
const pageDisplayReady = ref(true)
const { updateViewport } = useTabletViewport()

const activeTab = ref('basic')

watch(activeTab, async () => {
  if (activeTab.value === 'gallery') {
    await nextTick()
    resizeDescription()
  }
})

const tabItems = computed(() => {
  const items = [
    { key: 'basic', label: t('events.addEdit.basics'), badge: Boolean(nameError.value || !String(form.name || '').trim()) },
    { key: 'schedule', label: t('events.addEdit.schedule') },
    { key: 'ticket', label: t('events.addEdit.ticketGoods'), badge: Boolean(ticketPriceError.value || hasOtherExpenseValidationError.value || hasDayTicketValidationError.value) },
    { key: 'gallery', label: t('events.addEdit.galleryNotes') }
  ]

  if (showsTracks.value) {
    items.push({ key: 'music', label: t('events.addEdit.tracks') })
  }

  return items
})

const linkedGoodsList = computed(() =>
  form.linkedGoodsIds.map((id) => goodsStore.getById(id)).filter(Boolean)
)

function buildOtherExpenseRow() {
  return {
    id: `expense_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    amount: ''
  }
}

function normalizeOtherExpenseRow(item = {}) {
  return {
    id: String(item.id || `expense_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
    name: String(item.name || '').trim(),
    amount: String(item.amount || '').trim()
  }
}

function sanitizeOtherExpenses(expenses) {
  return (Array.isArray(expenses) ? expenses : [])
    .map((item) => normalizeOtherExpenseRow(item))
    .filter((item) => item.name || item.amount)
}

const otherExpenseValidation = computed(() => (
  form.otherExpenses.map((expense) => {
    const name = String(expense?.name || '').trim()
    const amount = String(expense?.amount || '').trim()

    if (!name && !amount) {
      return { nameError: '', amountError: '' }
    }

    const amountResult = amount ? validateNumericPrice(amount) : { valid: false, message: t('events.addEdit.priceRequired') }
    return {
      nameError: name ? '' : t('events.addEdit.expenseNameRequired'),
      amountError: amountResult.valid ? '' : amountResult.message
    }
  })
))

const hasOtherExpenseValidationError = computed(() => (
  otherExpenseValidation.value.some((item) => item.nameError || item.amountError)
))

// ── 逐天票务（多天活动各天票价/票种不同）──

const showDayTicketInput = ref(false)
const dayTicketPanelRef = ref(null)

const dayCount = computed(() => parseDayCount(form.dates))

const showEventDateSheet = ref(false)
const showUploaderSheet = ref(false)

const eventDateDisplay = computed(() => formatEventDateDisplay(
  form.dates,
  { daysUnit: t('events.dateSheet.daysUnit') }
))

function openEventDateSheet() {
  showEventDateSheet.value = true
}

function onEventDateConfirm(payload) {
  form.dates = Array.isArray(payload) ? payload.map((d) => String(d || '')).filter(Boolean) : []
}

const hasDayTicketValue = computed(() => (
  form.dayTicketList.some((item) => (
    item && (String(item.price ?? '').trim() || String(item.ticketType ?? '').trim())
  ))
))

const dayTicketToggleTitle = computed(() => {
  if (showDayTicketInput.value) return t('events.addEdit.dayTicketToggleOpen')
  return hasDayTicketValue.value ? t('events.addEdit.dayTicketToggleEdit') : t('events.addEdit.dayTicketToggleSet')
})

const dayTicketToggleDesc = computed(() => {
  if (showDayTicketInput.value) return t('events.addEdit.dayTicketDescOpen')
  return hasDayTicketValue.value ? t('events.addEdit.dayTicketDescEdit') : t('events.addEdit.dayTicketDescSet')
})

// 主票价输入在逐天面板展开时禁用（镜像谷子逐份入手价），由逐天合计接管
const disableTicketPriceInput = computed(() => dayCount.value >= 2 && showDayTicketInput.value)

// 逐天地点展开时同样接管总地点输入：面板收起或单天活动则恢复可编辑（口径与逐天票价一致）
const disableLocationInput = computed(() => dayCount.value >= 2 && showDayLocationInput.value)

// 已填价格合计：全部填满即总价；部分填写时同步为 ticketPrice 基线，避免列表页统计残留旧汇总
const filledDayTicketTotal = computed(() => {
  let total = 0
  let hasAny = false
  for (const item of form.dayTicketList) {
    const numeric = Number.parseFloat(String(item?.price ?? '').trim())
    if (Number.isFinite(numeric) && numeric >= 0) {
      total += numeric
      hasAny = true
    }
  }
  return hasAny ? `${Math.round(total * 100) / 100}` : ''
})

const dayTicketValidation = computed(() => (
  form.dayTicketList.map((item) => {
    const price = String(item?.price ?? '').trim()
    if (!price) return ''
    const result = validateNumericPrice(price)
    return result.valid ? '' : result.message
  })
))

const hasDayTicketValidationError = computed(() => dayTicketValidation.value.some(Boolean))

function dayDateAt(index) {
  return getDayDate(form.dates, index)
}

// 日期区间变化时增减行：已有值保留，新行留空；行数始终与天数对齐（模板 v-model 依赖下标存在）
function syncDayTicketListLength() {
  const targetLength = dayCount.value
  if (targetLength < 2) return
  const current = Array.isArray(form.dayTicketList) ? form.dayTicketList : []
  form.dayTicketList = Array.from({ length: targetLength }, (_, index) => {
    const item = current[index]
    return item && typeof item === 'object'
      ? { price: String(item.price ?? ''), ticketType: String(item.ticketType ?? '') }
      : { price: '', ticketType: '' }
  })
}

// 逐天地点行数与天数对齐；单天/无日期直接清空（store 归一化同样不保留单天逐天地点）
function syncDayLocationListLength() {
  const targetLength = dayCount.value
  if (targetLength < 2) {
    if (form.dayLocations.length) form.dayLocations = []
    return
  }
  const current = Array.isArray(form.dayLocations) ? form.dayLocations : []
  form.dayLocations = Array.from({ length: targetLength }, (_, index) => (
    current[index] && typeof current[index] === 'object'
      ? normalizeDayLocationRow(current[index])
      : buildEmptyDayLocationRow()
  ))
}

watch(
  () => form.dates,
  () => {
    syncDayTicketListLength()
    syncDayLocationListLength()
  }
)

// 逐天数据变化时保持 ticketPrice 同步（卡片与票务统计读 ticketPrice）
watch(
  () => form.dayTicketList,
  () => {
    if (!showDayTicketInput.value || dayCount.value < 2) return
    if (filledDayTicketTotal.value) {
      form.ticketPrice = filledDayTicketTotal.value
    }
  },
  { deep: true }
)

// 展开面板：尚无逐天数据时以已填门票价格作为每天初始价（统一票价起步，再单天微调）
function toggleDayTicketPanel() {
  showDayTicketInput.value = !showDayTicketInput.value
  if (showDayTicketInput.value && dayCount.value >= 2 && !hasDayTicketValue.value) {
    const base = normalizeDayTicketPrice(form.ticketPrice)
    if (base) {
      form.dayTicketList = form.dayTicketList.map(() => ({ price: base, ticketType: '' }))
    }
  }
}

function clearDayTicketList() {
  form.dayTicketList = []
  showDayTicketInput.value = false
}

// ── 逐天地点（多天活动各天场馆不同；与逐天票务同下标对齐）──

const showDayLocationInput = ref(false)
const dayLocationDetecting = reactive({})

function buildEmptyDayLocationRow() {
  return { location: '', city: '', latitude: '', longitude: '' }
}

function normalizeDayLocationRow(item = {}) {
  return {
    location: String(item.location ?? ''),
    city: String(item.city ?? ''),
    latitude: String(item.latitude ?? ''),
    longitude: String(item.longitude ?? '')
  }
}

const hasDayLocationValue = computed(() => (
  form.dayLocations.some((item) => (
    item && (String(item.location ?? '').trim() || String(item.city ?? '').trim())
  ))
))

const dayLocationToggleTitle = computed(() => {
  if (showDayLocationInput.value) return t('events.addEdit.dayLocationToggleOpen')
  return hasDayLocationValue.value ? t('events.addEdit.dayLocationToggleEdit') : t('events.addEdit.dayLocationToggleSet')
})

const dayLocationToggleDesc = computed(() => {
  if (showDayLocationInput.value) return t('events.addEdit.dayLocationDescOpen')
  return hasDayLocationValue.value ? t('events.addEdit.dayLocationDescEdit') : t('events.addEdit.dayLocationDescSet')
})

// 展开面板：尚无逐天地点时以活动级地点为每天初始值（含已识别的城市/坐标，免重复定位）
function toggleDayLocationPanel() {
  showDayLocationInput.value = !showDayLocationInput.value
  if (showDayLocationInput.value && dayCount.value >= 2 && !hasDayLocationValue.value) {
    const base = normalizeDayLocationRow(form)
    if (String(base.location).trim() || String(base.city).trim()) {
      form.dayLocations = form.dayLocations.map(() => ({ ...base }))
    }
  }
}

function clearDayLocationList() {
  form.dayLocations = form.dayLocations.map(() => buildEmptyDayLocationRow())
  showDayLocationInput.value = false
}

function dayLocationCityAt(index) {
  return String(form.dayLocations[index]?.city || '').trim()
}

function clearDayLocationCity(index) {
  const row = form.dayLocations[index]
  if (!row) return
  form.dayLocations[index] = { ...row, city: '', latitude: '', longitude: '' }
}

async function onDayLocationBlur(index) {
  const row = form.dayLocations[index]
  const address = String(row?.location || '').trim()
  if (!address) {
    // 清空地点文本时同步清掉识别结果，避免留下「地点空、城市旧」的脏行
    if (row && (row.city || row.latitude || row.longitude)) {
      clearDayLocationCity(index)
    }
    return
  }
  if (dayLocationDetecting[index]) return

  dayLocationDetecting[index] = true
  const result = await geocodeAddressToCity(address)
  dayLocationDetecting[index] = false

  // 等待期间行可能被日期改动重建、或文本又被改掉：结果与当前文本不一致就丢弃
  const current = form.dayLocations[index]
  if (!result || !current || String(current.location || '').trim() !== address) return

  const combined = combineCityDistrict(result.city, result.district)
  form.dayLocations[index] = { ...current, city: combined, latitude: result.latitude || '', longitude: result.longitude || '' }
}

function setActiveTab(tabKey, options = {}) {
  if (!tabItems.value.some((item) => item.key === tabKey)) return
  activeTab.value = tabKey
  if (options.scroll === false) return
  nextTick(() => {
    const scrollRoot = document.querySelector('.event-add-page .page-body')
    scrollToTopAnimated(() => scrollRoot, 220)
  })
}

function buildDraftPayload() {
  return {
    routeKey: route.fullPath,
    mode: isEdit.value ? 'edit' : 'add',
    editId: editId.value ? String(editId.value) : '',
    form: {
      name: String(form.name || ''),
      type: String(form.type || ''),
      dates: Array.isArray(form.dates) ? [...form.dates] : [],
      location: String(form.location || ''),
      city: String(form.city || ''),
      latitude: String(form.latitude || ''),
      longitude: String(form.longitude || ''),
      description: String(form.description || ''),
      coverImage: String(form.coverImage || ''),
      photos: Array.isArray(form.photos) ? form.photos.map((item) => ({ ...item })) : [],
      tracks: Array.isArray(form.tracks) ? form.tracks.map((item) => ({ ...item })) : [],
      ticketPrice: String(form.ticketPrice || ''),
      ticketType: String(form.ticketType || ''),
      seatInfo: String(form.seatInfo || ''),
      dayTicketList: Array.isArray(form.dayTicketList) ? form.dayTicketList.map((item) => ({ ...item })) : [],
      dayLocations: Array.isArray(form.dayLocations) ? form.dayLocations.map((item) => ({ ...item })) : [],
      otherExpenses: Array.isArray(form.otherExpenses) ? form.otherExpenses.map((item) => ({ ...item })) : [],
      linkedGoodsIds: Array.isArray(form.linkedGoodsIds) ? [...form.linkedGoodsIds] : [],
      tags: Array.isArray(form.tags) ? [...form.tags] : [],
      bilibiliUploaders: Array.isArray(form.bilibiliUploaders) ? form.bilibiliUploaders.map((item) => ({ ...item })) : []
    }
  }
}

function applyFormSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return
  form.name = String(snapshot.name || '')
  form.type = String(snapshot.type || '')
  form.dates = Array.isArray(snapshot.dates)
    ? snapshot.dates.map((d) => String(d || '')).filter(Boolean)
    : []
  form.location = String(snapshot.location || '')
  form.city = String(snapshot.city || '')
  form.latitude = String(snapshot.latitude || '')
  form.longitude = String(snapshot.longitude || '')
  form.description = String(snapshot.description || '')
  form.coverImage = String(snapshot.coverImage || '')
  form.photos = Array.isArray(snapshot.photos) ? snapshot.photos.map((item) => ({ ...item })) : []
  form.tracks = Array.isArray(snapshot.tracks) ? snapshot.tracks.map((item) => ({ ...item })) : []
  form.ticketPrice = String(snapshot.ticketPrice || '')
  form.ticketType = String(snapshot.ticketType || '')
  form.seatInfo = String(snapshot.seatInfo || '')
  form.dayTicketList = Array.isArray(snapshot.dayTicketList)
    ? snapshot.dayTicketList.map((item) => ({ price: String(item?.price ?? ''), ticketType: String(item?.ticketType ?? '') }))
    : []
  form.dayLocations = Array.isArray(snapshot.dayLocations)
    ? snapshot.dayLocations.map((item) => normalizeDayLocationRow(item))
    : []
  syncDayTicketListLength()
  syncDayLocationListLength()
  showDayTicketInput.value = hasDayTicketValue.value
  showDayLocationInput.value = hasDayLocationValue.value
  form.otherExpenses = Array.isArray(snapshot.otherExpenses) ? snapshot.otherExpenses.map((item) => normalizeOtherExpenseRow(item)) : []
  form.linkedGoodsIds = Array.isArray(snapshot.linkedGoodsIds) ? [...snapshot.linkedGoodsIds] : []
  form.tags = Array.isArray(snapshot.tags) ? [...snapshot.tags] : []
  form.bilibiliUploaders = Array.isArray(snapshot.bilibiliUploaders)
    ? snapshot.bilibiliUploaders.map((item) => mergeBilibiliUploaderProfile(item)).filter(Boolean)
    : []
  cityDetected.value = form.city
}

function saveDraftForPicker() {
  sessionStorage.setItem(EVENT_ADD_DRAFT_KEY, JSON.stringify(buildDraftPayload()))
}

function restoreDraftFromPicker() {
  const raw = sessionStorage.getItem(EVENT_ADD_DRAFT_KEY)
  if (!raw) return false

  sessionStorage.removeItem(EVENT_ADD_DRAFT_KEY)

  try {
    const parsed = JSON.parse(raw)
    const mode = isEdit.value ? 'edit' : 'add'
    const currentEditId = editId.value ? String(editId.value) : ''
    if (parsed?.routeKey !== route.fullPath) return false
    if (parsed?.mode !== mode) return false
    if (String(parsed?.editId || '') !== currentEditId) return false
    applyFormSnapshot(parsed.form)
    return true
  } catch {
    return false
  }
}

function applyPickerSelectionResult() {
  const pickerResult = readEventLinkedGoodsPickerResult()
  if (pickerResult) {
    form.linkedGoodsIds = [...pickerResult]
    return true
  }
  return false
}

// 从链接导入（活动列表 FAB → 弹层解析+场次选择）跳转过来的预填：
// 预填数据经 sessionStorage（eventImportPrefill），读后即删；只在新增模式生效，
// 且不覆盖已填字段；需在基线捕获前调用，避免立刻退出被当未保存修改
function applyImportPrefill() {
  if (isEdit.value) return false
  const payload = consumeImportPrefill()
  const patch = buildImportFormPatch(payload)
  if (!patch) return false

  if (patch.name && !String(form.name || '').trim()) {
    syncField('name', { target: { value: patch.name } })
  }
  if (patch.location && !String(form.location || '').trim()) {
    syncField('location', { target: { value: patch.location } })
  }
  if (patch.coverImage && !String(form.coverImage || '').trim()) {
    form.coverImage = patch.coverImage
  }
  if (Array.isArray(patch.dates) && patch.dates.length > 0) {
    form.dates = [...patch.dates]
    if (Array.isArray(patch.dayTicketList) && patch.dayTicketList.length > 0) {
      // dates 赋值会触发 syncDayTicketListLength watch 生成空行；直接给完整行
      //（长度一致时已有值保留）
      form.dayTicketList = patch.dayTicketList.map((row) => ({ price: row.price, ticketType: row.ticketType }))
    } else if (patch.ticketPrice) {
      form.ticketPrice = patch.ticketPrice
    }
    if (patch.ticketType) form.ticketType = patch.ticketType
  }
  if (form.location) {
    void detectCityFromLocation()
  }
  return true
}

watch(
  () => form.name,
  (value) => {
    if (String(value || '').trim()) {
      nameError.value = ''
    }
  }
)

watch(
  () => form.ticketPrice,
  (value) => {
    if (validateNumericPrice(value).valid) {
      ticketPriceError.value = ''
    }
  }
)

watch(
  () => form.type,
  () => {
    if (!showsTracks.value && activeTab.value === 'music') {
      activeTab.value = 'basic'
    }
  }
)

watch(
  tabItems,
  (items) => {
    if (!items.some((item) => item.key === activeTab.value)) {
      activeTab.value = items[0]?.key || 'basic'
    }
  },
  { immediate: true }
)

// Do not persist event editor tab to sessionStorage; always default to 'basic'.

async function loadEditData() {
  if (!isEdit.value) return
  const id = editId.value
  const existing = eventsStore.getById(id)
  if (!existing) return

  form.name = existing.name || ''
  form.type = existing.type || ''
  form.dates = resolveEventDates(existing)
  form.location = existing.location || ''
  form.city = existing.city || ''
  form.latitude = existing.latitude || ''
  form.longitude = existing.longitude || ''
  cityDetected.value = form.city
  form.description = existing.description || ''
  form.coverImage = existing.coverImage || ''
  form.photos = existing.photos ? [...existing.photos] : []
  form.tracks = Array.isArray(existing.tracks) ? existing.tracks.map((item) => ({ ...item })) : []
  form.ticketPrice = existing.ticketPrice || ''
  form.ticketType = existing.ticketType || ''
  form.seatInfo = existing.seatInfo || ''
  form.dayTicketList = Array.isArray(existing.dayTicketList)
    ? existing.dayTicketList.map((item) => ({ price: String(item?.price ?? ''), ticketType: String(item?.ticketType ?? '') }))
    : []
  form.dayLocations = Array.isArray(existing.dayLocations)
    ? existing.dayLocations.map((item) => normalizeDayLocationRow(item))
    : []
  syncDayTicketListLength()
  syncDayLocationListLength()
  showDayTicketInput.value = hasDayTicketValue.value
  showDayLocationInput.value = hasDayLocationValue.value
  form.otherExpenses = Array.isArray(existing.otherExpenses) ? existing.otherExpenses.map((item) => normalizeOtherExpenseRow(item)) : []
  form.linkedGoodsIds = existing.linkedGoodsIds ? [...existing.linkedGoodsIds] : []
  form.tags = existing.tags ? [...existing.tags] : []
  form.bilibiliUploaders = Array.isArray(existing.bilibiliUploaders)
    ? existing.bilibiliUploaders.map((item) => mergeBilibiliUploaderProfile(item)).filter(Boolean)
    : []
}

function validateName() {
  const result = validateTextName(form.name, { label: t('events.addEdit.eventName') })
  if (result.valid) {
    nameError.value = ''
    return true
  }
  nameError.value = result.message
  nameInputRef.value?.focus?.()
  nameInputRef.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  return false
}

function validateTicketPrice() {
  const result = validateNumericPrice(form.ticketPrice)
  if (result.valid) {
    ticketPriceError.value = ''
    return true
  }

  ticketPriceError.value = result.message
  ticketPriceInputRef.value?.focus?.()
  ticketPriceInputRef.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  return false
}

function addOtherExpense() {
  form.otherExpenses.push(buildOtherExpenseRow())
}

function removeOtherExpense(index) {
  form.otherExpenses.splice(index, 1)
}

function updateOtherExpenseField(index, key, event) {
  const nextValue = String(event?.target?.value || '')
  form.otherExpenses = form.otherExpenses.map((item, currentIndex) => (
    currentIndex === index
      ? { ...item, [key]: nextValue }
      : item
  ))
}

function getReturnToRoute() {
  const value = route.query.returnTo
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed || ''
}

async function handleSubmit() {
  await commitActiveInput()
  form.name = String(form.name || '').trim()
  if (!validateName()) {
    setActiveTab('basic', { scroll: false })
    return
  }
  if (!validateTicketPrice()) {
    setActiveTab('ticket', { scroll: false })
    return
  }
  if (hasDayTicketValidationError.value) {
    // 面板收起时展开，让用户能看到出错的行
    showDayTicketInput.value = true
    setActiveTab('ticket', { scroll: false })
    nextTick(() => {
      dayTicketPanelRef.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    })
    return
  }
  if (hasOtherExpenseValidationError.value) {
    setActiveTab('ticket', { scroll: false })
    return
  }



  if (form.type !== 'exhibition') {
    form.ticketType = ''
  }
  if (form.type !== 'concert') {
    form.seatInfo = ''
  }

  const payload = {
    ...form,
    otherExpenses: sanitizeOtherExpenses(form.otherExpenses)
  }
  if (isEdit.value) {
    await eventsStore.updateEventRecord(editId.value, payload)
  } else {
    await eventsStore.addEventRecord(payload)
    // 确保列表页面能立刻看到新增项：刷新 store 列表以同步来源数据库
    try {
      await eventsStore.refreshList()
    } catch (e) {
      // ignore
    }
  }
  sessionStorage.removeItem(EVENT_ADD_DRAFT_KEY)
  markLeaveAllowed()
  const fallbackTarget = isEdit.value ? `/events/${editId.value}` : '/events'
  const targetPath = getReturnToRoute() || fallbackTarget
  runWithRouteTransition(
    () => router.replace(targetPath),
    { direction: 'back' }
  )
}

const showCoverEditor = ref(false)
const coverEditorSource = ref(null)
const pendingCoverTempUri = ref('')

const coverShareInput = ref('')
const coverImporting = ref(false)

const COVER_IMPORT_ERROR_KEYS = {
  noUrl: 'events.addEdit.coverImportFailNoUrl',
  unsupported: 'events.addEdit.coverImportFailUnsupported',
  noCover: 'events.addEdit.coverImportFailNoCover',
  network: 'events.addEdit.coverImportFailNetwork'
}

// 分享链接 → 自动抓取封面：与谷子导入同策略，直接存平台图床 CDN 链接，
// 不走本地落盘；活动名为空时顺手回填解析出的标题
async function parseShareCover() {
  if (coverImporting.value) return
  const text = String(coverShareInput.value || '').trim()
  if (!text) {
    showGlobalToast(t('events.addEdit.coverImportFailNoUrl'))
    return
  }
  coverImporting.value = true
  try {
    const parsed = await parseEventCoverFromShareText(text)
    if (!parsed.ok) {
      showGlobalToast(t(COVER_IMPORT_ERROR_KEYS[parsed.reason] || 'events.addEdit.coverImportFailNetwork'))
      return
    }
    if (!String(form.name || '').trim() && parsed.title) {
      form.name = parsed.title
      syncField('name', { target: { value: parsed.title } })
    }
    if (!String(form.location || '').trim() && parsed.location) {
      form.location = parsed.location
      syncField('location', { target: { value: parsed.location } })
      void detectCityFromLocation()
    }
    form.coverImage = parsed.coverUrl
    coverShareInput.value = ''
    showGlobalToast(t('events.addEdit.coverImportSuccess'))
  } catch {
    showGlobalToast(t('events.addEdit.coverImportFailNetwork'))
  } finally {
    coverImporting.value = false
  }
}

async function pickCoverImage() {
  try {
    const picked = await pickLinkedLocalImages(1)
    if (!picked.length) return
    const source = picked[0]
    const dataUrl = await readLocalImageAsDataUrl(source.uri, source.localPath)
    if (!dataUrl) return
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) return
    const mime = match[1]
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const ext = mime.includes('png') ? 'png' : (mime.includes('webp') ? 'webp' : 'jpg')
    coverEditorSource.value = new File([bytes], `cover_${Date.now()}.${ext}`, { type: mime })
    pendingCoverTempUri.value = source.uri
    showCoverEditor.value = true
  } catch {
    // user cancelled
  }
}

async function onCoverEditorSave(result) {
  showCoverEditor.value = false
  if (!result?.file) return
  try {
    const oldPaths = []
    if (pendingCoverTempUri.value) {
      const p = extractManagedLocalImagePath(pendingCoverTempUri.value)
      if (p) oldPaths.push(p)
    }
    if (form.coverImage) {
      const p = extractManagedLocalImagePath(form.coverImage)
      if (p) oldPaths.push(p)
    }
    pendingCoverTempUri.value = ''
    const saved = await saveLocalImage(result.file)
    if (saved?.uri) {
      form.coverImage = saved.uri
      if (oldPaths.length) await deleteManagedLocalImages(oldPaths)
    }
  } catch (e) {
    console.error('[EventAdd] save cover failed', e)
  }
}

watch(showCoverEditor, async (shown) => {
  if (shown) return
  if (!pendingCoverTempUri.value) return
  const p = extractManagedLocalImagePath(pendingCoverTempUri.value)
  pendingCoverTempUri.value = ''
  if (p) await deleteManagedLocalImages([p])
})

async function pickPhoto() {
  try {
    const results = await pickLinkedLocalImages()
    for (const result of results) {
      if (!result?.uri) continue
      form.photos.push({
        id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        uri: result.uri,
        caption: ''
      })
    }
  } catch {
    // user cancelled
  }
}

function removePhoto(index) {
  form.photos.splice(index, 1)
}

function removeLinkedGoods(id) {
  form.linkedGoodsIds = form.linkedGoodsIds.filter((gid) => gid !== id)
}

function addUploader(uploader) {
  const mid = String(uploader?.mid || '').trim()
  if (!mid) return
  cacheBilibiliUploaderProfile({ ...uploader, mid })
  if (form.bilibiliUploaders.some((item) => String(item?.mid || '') === mid)) return
  form.bilibiliUploaders = [...form.bilibiliUploaders, { ...uploader, mid }]
}

function uploaderDisplayName(uploader) {
  const name = String(uploader?.name || '').trim()
  return name || (uploader?.mid ? `UID ${uploader.mid}` : 'Bilibili')
}

function removeUploader(mid) {
  const normalizedMid = String(mid || '').trim()
  form.bilibiliUploaders = form.bilibiliUploaders.filter((item) => String(item?.mid || '') !== normalizedMid)
}

async function openGoodsPicker() {
  saveDraftForPicker()
  sessionStorage.setItem(EVENT_ADD_RETURN_TAB_KEY, 'ticket')
  isNavigatingToPicker.value = true
  markLeaveAllowed()
  await nextTick()
  runWithRouteTransition(
    () => router.push({
      name: 'event-link-goods',
      query: {
        selected: form.linkedGoodsIds.join(','),
        returnTo: route.fullPath
      }
    }),
    { direction: 'forward' }
  )
}

function syncField(key, event) {
  syncFieldValue(form, key, event)
}

function syncFieldLater(key, event) {
  syncFieldValueNextFrame(form, key, event)
}

function onLocationBlur(event) {
  syncField('location', event)
  void detectCityFromLocation()
}

async function detectCityFromLocation() {
  const address = String(form.location || '').trim()
  if (!address) {
    form.city = ''
    cityDetected.value = ''
    return
  }
  // 失焦本身是低频操作，每次失焦都重新识别（若结果相同会覆盖成一致值，无害）；
  // 用 cityDetecting 防并发即可，避免「地址没变就跳过」导致用户以为没触发请求。
  if (cityDetecting.value) return

  cityDetecting.value = true
  const result = await geocodeAddressToCity(address)
  cityDetecting.value = false

  if (result) {
    const combined = combineCityDistrict(result.city, result.district)
    form.city = combined
    form.latitude = result.latitude || ''
    form.longitude = result.longitude || ''
    cityDetected.value = combined
  }
}

// 用户手动叉掉识别结果：清空城市与坐标，之后保存不会再写入该字段
function clearCity() {
  if (cityDetecting.value) return
  form.city = ''
  form.latitude = ''
  form.longitude = ''
  cityDetected.value = ''
}

onBeforeMount(() => {
  scrollToTopAnimated(() => null, 0)
  try {
    const returnTab = sessionStorage.getItem(EVENT_ADD_RETURN_TAB_KEY)
    sessionStorage.removeItem(EVENT_ADD_RETURN_TAB_KEY)
    activeTab.value = returnTab === 'ticket' ? 'ticket' : 'basic'
  } catch {
    // ignore
  }
})

onMounted(() => {
  syncEventAddScrollLock(true)
  updateViewport()

  // Prefer instant first paint: warm stores in background instead of blocking route enter.
  void (async () => {
    if (!eventsStore.isReady) {
      await eventsStore.init()
    }
    if (!goodsStore.isReady) {
      await goodsStore.init()
    }

    if (isEdit.value) {
      await loadEditData()
    }

    // 基线必须在草稿恢复之前：从选谷子页带回的输入仍视为未保存修改
    applyImportPrefill()
    captureEventFormBaseline()
    restoreDraftFromPicker()
    if (applyPickerSelectionResult()) {
      setActiveTab('ticket', { scroll: false })
    }
    isNavigatingToPicker.value = false
  })()
})

onActivated(async () => {
  isNavigatingToPicker.value = false
  restoreDraftFromPicker()
  if (applyPickerSelectionResult()) {
    setActiveTab('ticket', { scroll: false })
  }
})

onDeactivated(() => {
  // keep view visible state stable; entering the page should feel instant.
})

onBeforeUnmount(() => {
  syncEventAddScrollLock(false)
})
</script>

<style scoped>
.event-add-page {
  height: 100dvh;
  overflow: hidden;
  background: var(--app-bg-gradient);
}

.event-add-page--navigating {
  visibility: hidden;
}

.event-add-page--restoring {
  visibility: hidden;
}

.event-add-page .page-body {
  padding: 0 0 120px;
  overscroll-behavior-y: contain;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.editor-form {
  width: min(100%, 2048px);
  margin: 0 auto;
  padding: 0 var(--page-padding);
}

.event-add-page .page-body::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

.editor-shell {
  display: grid;
  gap: 22px;
}

.preview-column,
.form-column {
  min-width: 0;
}

.preview-stage {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.preview-stage__glow {
  position: absolute;
  inset: 40px 16px auto;
  height: 220px;
  border-radius: var(--radius-pill);
  background: rgba(80, 90, 120, 0.08);
  filter: blur(28px);
  pointer-events: none;
}

.preview-card {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 4 / 4.6;
  border-radius: 32px;
  overflow: hidden;
  background: linear-gradient(180deg, #2a2d35, #1d2028);
  box-shadow: var(--app-shadow);
}

.preview-card--empty {
  background: linear-gradient(180deg, #2c2f38, #242731);
}

.preview-card__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-card__fallback {
  color: rgba(255, 255, 255, 0.88);
  font-size: 78px;
  font-weight: 700;
  letter-spacing: -0.05em;
}

.preview-copy-card {
  padding: 28px;
  border-radius: var(--radius-large);
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
}

.preview-copy-card__label {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.preview-copy-card__title {
  margin-top: 10px;
  color: var(--app-text);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.04em;
}

.preview-copy-card__desc {
  margin-top: 12px;
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  line-height: 1.7;
}

.hero-panel {
  position: relative;
  display: grid;
  gap: 18px;
}

.hero-panel__icon {
  width: 112px;
  height: 112px;
  margin: 0 auto;
  border-radius: 30px;
  background: color-mix(in srgb, var(--app-surface-soft) 92%, var(--app-surface));
  box-shadow: var(--app-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--app-text-secondary);
  font-size: 56px;
  font-weight: 700;
}

.hero-panel__card,
.field-card {
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
}

.hero-panel__card {
  padding: 24px;
  border-radius: 32px;
}

.hero-panel__label,
.section-label {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hero-panel__title,
.section-title {
  color: var(--app-text);
  font-weight: 700;
  letter-spacing: -0.04em;
}

.hero-panel__title {
  margin-top: 8px;
  font-size: 26px;
  line-height: 1.3;
}

.hero-panel__desc {
  margin-top: 10px;
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  line-height: 1.7;
}

.hero-panel__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 18px;
}

.metric-box {
  padding: 16px;
  border-radius: var(--radius-large);
  background: color-mix(in srgb, var(--app-surface-soft) 88%, transparent);
}

.metric-box__label {
  display: block;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.metric-box__value {
  display: block;
  margin-top: 8px;
  color: var(--app-text);
  font-size: var(--font-display);
  font-weight: 700;
}

.form-section {
  margin-top: 18px;
}

.form-section--tabs {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-tab-nav {
  position: sticky;
  top: 0;
  z-index: 12;
}

:deep(.tab-nav) {
  display: flex;
  justify-content: safe center;
  align-items: center;
  width: 100%;
  padding: 8px;
  border: 1px solid color-mix(in srgb, var(--app-text) 6%, transparent);
  border-radius: var(--radius-large);
  background: color-mix(in srgb, var(--app-surface) 78%, transparent);
  box-shadow: 0 12px 30px color-mix(in srgb, var(--app-text) 8%, transparent);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  scrollbar-width: none;
  overflow-x: auto;
  overflow-y: hidden;
}

:deep(.tab-nav__scroll) {
  display: flex;
  gap: 10px;
  width: max-content;
}

:deep(.tab-nav::-webkit-scrollbar) {
  display: none;
}

:deep(.tab-nav__item) {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: max-content;
  min-height: 42px;
  padding: 0 16px;
  border: none;
  border-radius: var(--radius-medium);
  background: transparent;
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  font-weight: 600;
  transition: transform 0.18s ease, background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
}

:deep(.tab-nav__item--active) {
  background: linear-gradient(135deg, color-mix(in srgb, var(--app-text) 95%, transparent), color-mix(in srgb, var(--app-text) 18%, #303038));
  color: var(--app-surface);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--app-text) 18%, transparent);
}

:deep(.tab-nav__badge) {
  width: 7px;
  height: 7px;
  border-radius: var(--radius-pill);
  background: currentColor;
  box-shadow: 0 0 0 4px rgba(199, 68, 68, 0.12);
}

:deep(.tab-nav__item--active .tab-nav__badge) {
  background: #ff9f8f;
  box-shadow: 0 0 0 4px rgba(255, 159, 143, 0.18);
}

.form-tab-content {
  position: relative;
}

.tab-panel {
  animation: tab-panel-enter 0.22s ease;
}

@keyframes tab-panel-enter {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.section-head {
  margin-bottom: 12px;
}

.section-title {
  margin-top: 4px;
  font-size: var(--font-title-xl);
}

.field-card {
  padding: 18px;
  border-radius: var(--radius-large);
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.field input,
.field textarea {
  max-width: 100%;
}

.field--half {
  grid-column: span 1;
}

.field--full {
  grid-column: 1 / -1;
}

.field--textarea textarea {
  min-height: 132px;
}

.field-label {
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  font-weight: 600;
}

.field-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  border: none;
  background: transparent;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  font-weight: 500;
  line-height: 1.2;
  padding: 0;
  margin-top: -2px;
}

.field-add-btn:active {
  transform: scale(0.96);
}

.field-add-btn svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.field-hint,
.field-error {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.field-city-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--app-surface-soft) 88%, transparent);
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 600;
}

.field-city-tag__spinner {
  width: 10px;
  height: 10px;
  border: 2px solid color-mix(in srgb, var(--app-text-tertiary) 30%, transparent);
  border-top-color: var(--app-text-secondary);
  border-radius: 50%;
  animation: field-city-tag-spin 0.8s linear infinite;
}

.field-city-tag__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-left: 2px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-text-tertiary) 18%, transparent);
  color: var(--app-text-secondary);
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}

.field-city-tag__clear svg {
  width: 9px;
  height: 9px;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
}

.field-city-tag__clear:active {
  background: color-mix(in srgb, var(--app-text-tertiary) 38%, transparent);
  color: var(--app-text-primary);
}

@keyframes field-city-tag-spin {
  to {
    transform: rotate(360deg);
  }
}

.required {
  color: #d15353;
}

.cover-import {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cover-import__input {
  flex: 1;
  min-width: 0;
  min-height: var(--input-height);
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  border-radius: var(--radius-card);
  background: var(--app-surface);
  color: var(--app-text);
  font-size: var(--font-subtitle);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.cover-import__input:focus-visible {
  outline: none;
  border-color: color-mix(in srgb, var(--app-text) 18%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--app-text) 8%, transparent);
}

.cover-import__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--input-height);
  padding: 0 18px;
  flex-shrink: 0;
  border: 1px solid color-mix(in srgb, var(--app-border) 90%, transparent);
  border-radius: var(--radius-card);
  background: var(--app-surface-soft);
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.16s ease, background 0.16s ease;
}

.cover-import__btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.field input,
.field textarea {
  width: 100%;
  min-height: var(--input-height);
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  border-radius: var(--radius-card);
  background: var(--app-surface);
  color: var(--app-text);
  font-size: var(--font-subtitle);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.field textarea {
  padding: 14px 16px;
  resize: vertical;
}

.field input:focus,
.field textarea:focus,
.date-field:focus-visible,
.outline-action:focus-visible,
.media-picker:focus-visible {
  outline: none;
  border-color: color-mix(in srgb, var(--app-text) 18%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--app-text) 8%, transparent);
}

.field--error input {
  border-color: rgba(209, 83, 83, 0.35);
}

.day-ticket-input--auto {
  opacity: 0.55;
  cursor: not-allowed;
}

.day-ticket-block {
  border-top: 1px solid color-mix(in srgb, var(--app-text) 8%, transparent);
  padding-top: 12px;
}

.day-ticket-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
}

.day-ticket-toggle__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.day-ticket-toggle__title {
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 600;
}

.day-ticket-toggle__desc {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.5;
}

.day-ticket-toggle__arrow {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  stroke: var(--app-text-tertiary);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.18s ease;
}

.day-ticket-toggle__arrow--open {
  transform: rotate(180deg);
}

.day-ticket-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.day-ticket-inline-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.day-ticket-inline-actions__label {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  font-weight: 500;
}

.day-ticket-clear-btn {
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--app-text) 10%, transparent);
  border-radius: var(--radius-pill);
  background: var(--app-surface);
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  font-weight: 600;
  line-height: 1;
  transition: transform 0.16s ease;
}

.day-ticket-clear-btn:active {
  transform: scale(0.98);
}

.day-ticket-row {
  display: grid;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--app-surface-soft) 90%, var(--app-surface));
}

.day-ticket-row__date {
  color: var(--app-text-secondary);
  font-size: var(--font-body);
  font-weight: 600;
}

.day-ticket-row__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 720px) {
  .day-ticket-row__grid {
    grid-template-columns: 1fr;
  }
}

.day-location-row__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

.date-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: var(--input-height);
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  border-radius: var(--radius-card);
  background: var(--app-surface);
  color: var(--app-text);
  font-size: var(--font-subtitle);
  text-align: left;
}

.date-field__value--placeholder {
  color: var(--app-placeholder);
}

.date-field__icon {
  width: 18px;
  height: 18px;
  stroke: var(--app-text-tertiary);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  flex-shrink: 0;
}

.media-picker {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  border-radius: var(--radius-large);
  background: color-mix(in srgb, var(--app-surface-soft) 82%, var(--app-surface));
  text-align: left;
}

.media-picker__preview {
  width: 88px;
  aspect-ratio: 4 / 4.6;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: linear-gradient(180deg, #2a2d35, #1d2028);
  flex-shrink: 0;
}

.media-picker__preview--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, #2c2f38, #242731);
  color: rgba(255, 255, 255, 0.84);
  font-size: var(--font-title);
  font-weight: 700;
}

.media-picker__preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.media-picker__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.media-picker__copy strong {
  color: var(--app-text);
  font-size: var(--font-subtitle);
  font-weight: 700;
}

.media-picker__copy span {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
  line-height: 1.6;
}

.linked-goods {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
  max-height: 260px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.linked-goods::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

.linked-goods__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-medium);
  background: var(--app-surface-soft);
}

.linked-goods__thumb {
  width: 42px;
  height: 42px;
  border-radius: var(--radius-xs);
  object-fit: cover;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, #2c2f38, #242731);
  color: rgba(255, 255, 255, 0.84);
  font-size: var(--font-body-lg);
  font-weight: 700;
  flex-shrink: 0;
}

.linked-goods__name {
  flex: 1;
  color: var(--app-text);
  font-size: var(--font-body-lg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.linked-goods__thumb--round {
  border-radius: 50%;
}

.linked-goods__thumb--fallback {
  font-size: var(--font-body-lg);
}

.uploader-list__item {
  align-items: center;
}

.uploader-list__name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.uploader-list__uid {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  font-weight: 400;
}

.linked-goods__remove {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: var(--app-surface);
  color: var(--app-text-tertiary);
  font-size: var(--font-title);
  line-height: 1;
}

.outline-action {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 48px;
  border: 1px dashed color-mix(in srgb, var(--app-border) 90%, transparent);
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  font-weight: 600;
}

.outline-action svg {
  width: 18px;
  height: 18px;
  stroke: currentColor;
  stroke-width: 2;
}

.outline-action--compact {
  flex: 0 0 auto;
  width: auto;
  min-height: 40px;
  padding: 0 14px;
  white-space: nowrap;
  align-self: flex-start;
}

.outline-action--compact span {
  white-space: nowrap;
}

.expense-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.expense-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.expense-section__hint {
  margin-top: 6px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.5;
}

.expense-list {
  display: grid;
  gap: 10px;
}

.expense-item {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--app-surface-soft) 90%, var(--app-surface));
}

.expense-item__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.expense-item__remove {
  width: fit-content;
  min-height: 36px;
  padding: 0 12px;
  border: none;
  border-radius: var(--radius-pill);
  background: rgba(209, 83, 83, 0.1);
  color: #c54f4f;
  font-size: var(--font-body);
  font-weight: 600;
}

.expense-section__empty {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
  line-height: 1.5;
}

.photo-upload-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.photo-upload__add,
.photo-upload__item {
  aspect-ratio: 1;
  border-radius: var(--radius-card);
  overflow: hidden;
}

.photo-upload__add {
  border: 1px dashed color-mix(in srgb, var(--app-border) 90%, transparent);
  background: color-mix(in srgb, var(--app-surface-soft) 88%, var(--app-surface));
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--app-text-tertiary);
}

.photo-upload__add svg {
  width: 22px;
  height: 22px;
  stroke: currentColor;
  stroke-width: 2;
}

.photo-upload__item {
  position: relative;
}

.photo-upload__item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo-upload__remove {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-text) 72%, transparent);
  color: var(--app-surface);
  font-size: var(--font-body-lg);
}

.float-footer {
  padding: 0;
}

.btn-primary {
  width: 100%;
  height: var(--button-height);
  border: none;
  border-radius: var(--radius-medium);
  background: var(--app-text);
  color: var(--app-surface);
  font-size: var(--font-title);
  font-weight: 600;
  box-shadow: var(--app-shadow);
  transition: transform 0.16s ease, opacity 0.16s ease;
}

.btn-primary:active {
  transform: scale(0.96);
  opacity: 0.94;
}

.btn-float {
  pointer-events: auto;
  border-radius: var(--radius-card);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--app-text) 28%, transparent);
}

@media (min-width: 900px) {
  .editor-shell {
    grid-template-columns: 480px minmax(0, 1fr);
    align-items: start;
    column-gap: 28px;
  }

  .preview-column {
    position: sticky;
    top: 0;
  }

  .hero-panel {
    margin-top: 0;
  }

  .form-tab-nav {
    width: fit-content;
    max-width: 100%;
    margin-inline: auto;
  }

  :deep(.tab-nav) {
    overflow-x: visible;
  }

  :deep(.tab-nav__item) {
    min-width: 132px;
  }

  .field--tablet-half {
    grid-column: span 1;
  }
}

@media (max-width: 899px) {
  .preview-copy-card {
    display: none;
  }

  .hero-panel__icon {
    width: 92px;
    height: 92px;
    font-size: 44px;
  }
}

@media (max-width: 720px) {
  .page-body {
    padding-bottom: 120px;
  }

  .field-grid,
  .hero-panel__metrics {
    grid-template-columns: 1fr;
  }

  .photo-upload-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .media-picker {
    align-items: flex-start;
  }
}

html.theme-dark .btn-float {
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.38);
}


</style>
