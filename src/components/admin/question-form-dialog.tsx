'use client'

import { useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { GradeBand } from '@prisma/client'
import { createQuestionAction, updateQuestionAction, uploadQuestionImageAction } from '@/app/admin/questions/actions'
import { useOnlineStatus } from '@/components/student/use-online-status'
import { CHOICE_SLOT_COUNT, validateQuestionForm } from '@/components/admin/question-form-validation'
import { admin } from '@/locales/vi/admin'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const GRADE_BAND_OPTIONS: GradeBand[] = ['GRADE_1', 'GRADE_2', 'GRADE_3']
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_IMAGE_BYTES = 2 * 1024 * 1024

type SkillOption = { id: string; name: string }

// Server→Client boundary: only plain serializable fields cross in.
type QuestionFields = {
  id: string
  prompt: string
  choices: string[]
  correctAnswer: string
  skillId: string
  gradeBand: GradeBand
  difficultyLevel: number
  imageUrl: string | null
}

type QuestionFormDialogProps =
  | { mode: 'create'; skills: SkillOption[]; trigger: ReactNode }
  | { mode: 'edit'; skills: SkillOption[]; trigger: ReactNode; question: QuestionFields }

function toChoiceSlots(choices: string[]): string[] {
  return Array.from({ length: CHOICE_SLOT_COUNT }, (_, index) => choices[index] ?? '')
}

export function QuestionFormDialog(props: QuestionFormDialogProps) {
  const isOnline = useOnlineStatus()
  const initial =
    props.mode === 'edit'
      ? {
          prompt: props.question.prompt,
          choices: toChoiceSlots(props.question.choices),
          correctIndex:
            props.question.choices.indexOf(props.question.correctAnswer) >= 0
              ? props.question.choices.indexOf(props.question.correctAnswer)
              : null,
          skillId: props.question.skillId as string | null,
          gradeBand: props.question.gradeBand as GradeBand | null,
          difficultyLevel: String(props.question.difficultyLevel),
          imageUrl: props.question.imageUrl,
        }
      : {
          prompt: '',
          choices: toChoiceSlots([]),
          correctIndex: null,
          skillId: null,
          gradeBand: null,
          difficultyLevel: '',
          imageUrl: null,
        }

  const [open, setOpen] = useState(false)
  const [prompt, setPrompt] = useState(initial.prompt)
  const [choices, setChoices] = useState<string[]>(initial.choices)
  const [correctIndex, setCorrectIndex] = useState<number | null>(initial.correctIndex)
  const [skillId, setSkillId] = useState<string | null>(initial.skillId)
  const [gradeBand, setGradeBand] = useState<GradeBand | null>(initial.gradeBand)
  const [difficultyLevel, setDifficultyLevel] = useState(initial.difficultyLevel)
  const [imageUrl, setImageUrl] = useState<string | null>(initial.imageUrl)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const fieldId = useId()

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen)
    setError(null)
    if (!nextOpen) {
      setPrompt(initial.prompt)
      setChoices(initial.choices)
      setCorrectIndex(initial.correctIndex)
      setSkillId(initial.skillId)
      setGradeBand(initial.gradeBand)
      setDifficultyLevel(initial.difficultyLevel)
      setImageUrl(initial.imageUrl)
      setIsUploading(false)
    }
  }

  function setChoiceAt(index: number, value: string) {
    setChoices((previous) => previous.map((choice, i) => (i === index ? value : choice)))
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!ALLOWED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setError(admin.imageInvalid)
      return
    }

    setError(null)
    setIsUploading(true)
    try {
      const formData = new FormData()
      formData.set('file', file)
      const result = await uploadQuestionImageAction(formData)
      if ('error' in result) {
        setError(result.error.code === 'INVALID_IMAGE' ? admin.imageInvalid : admin.imageUploadFailed)
        return
      }
      setImageUrl(result.data.imageUrl)
    } finally {
      setIsUploading(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const validated = validateQuestionForm({ prompt, choices, correctIndex, difficultyLevel })
    if (!validated.ok) {
      setError(admin[validated.errorKey])
      return
    }
    if (!skillId) {
      setError(admin.questionSkillRequired)
      return
    }
    if (!gradeBand) {
      setError(admin.questionGradeBandRequired)
      return
    }

    const payload = {
      prompt: validated.prompt,
      choices: validated.choices,
      correctAnswer: validated.correctAnswer,
      skillId,
      gradeBand,
      difficultyLevel: validated.difficultyLevel,
      imageUrl,
    }

    setIsSubmitting(true)
    try {
      const result =
        props.mode === 'create'
          ? await createQuestionAction(payload)
          : await updateQuestionAction({ ...payload, id: props.question.id })

      if ('error' in result) {
        setError(admin.questionSaveFailed)
        return
      }

      toast.success(props.mode === 'create' ? admin.questionCreatedToast : admin.questionUpdatedToast)
      // List re-renders via revalidatePath — no local list state (7.2 row pattern).
      handleOpenChange(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant={props.mode === 'create' ? 'default' : 'outline'} className="min-h-11" />}>
        {props.trigger}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.mode === 'create' ? admin.createQuestionCta : admin.editQuestionCta}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${fieldId}-prompt`}>{admin.questionPromptLabel}</Label>
            <Textarea
              id={`${fieldId}-prompt`}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={500}
              aria-describedby={error ? errorId : undefined}
              aria-invalid={Boolean(error)}
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">{admin.questionChoicesLabel}</legend>
            <p className="text-sm text-muted-foreground">{admin.questionCorrectAnswerHint}</p>
            {choices.map((choice, index) => (
              <div key={index} className="flex items-center gap-2">
                {/* 44px touch-target wrapper around the 20px radio (interaction floor) */}
                <span className="flex size-11 shrink-0 items-center justify-center">
                  <input
                    type="radio"
                    name={`${fieldId}-correct`}
                    aria-label={`${admin.questionChoicePlaceholder} ${index + 1}`}
                    className="size-5 accent-primary"
                    checked={correctIndex === index}
                    onChange={() => setCorrectIndex(index)}
                  />
                </span>
                <Input
                  value={choice}
                  onChange={(event) => setChoiceAt(index, event.target.value)}
                  placeholder={`${admin.questionChoicePlaceholder} ${index + 1}`}
                  maxLength={200}
                  aria-label={`${admin.questionChoicePlaceholder} ${index + 1}`}
                  aria-describedby={error ? errorId : undefined}
                />
              </div>
            ))}
          </fieldset>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${fieldId}-skill`}>{admin.questionSkillLabel}</Label>
            <Select value={skillId} onValueChange={(value) => setSkillId(value as string)}>
              <SelectTrigger id={`${fieldId}-skill`} className="w-full" aria-describedby={error ? errorId : undefined}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {props.skills.map((skill) => (
                  <SelectItem key={skill.id} value={skill.id}>
                    {skill.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${fieldId}-grade-band`}>{admin.questionGradeBandLabel}</Label>
            <Select value={gradeBand} onValueChange={(value) => setGradeBand(value as GradeBand)}>
              <SelectTrigger id={`${fieldId}-grade-band`} className="w-full" aria-describedby={error ? errorId : undefined}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GRADE_BAND_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {admin.gradeBandLabels[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${fieldId}-difficulty`}>{admin.questionDifficultyLabel}</Label>
            <Input
              id={`${fieldId}-difficulty`}
              type="number"
              min={1}
              max={5}
              value={difficultyLevel}
              onChange={(event) => setDifficultyLevel(event.target.value)}
              aria-describedby={error ? errorId : undefined}
              aria-invalid={Boolean(error)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${fieldId}-image`}>{admin.questionImageLabel}</Label>
            <input
              ref={fileInputRef}
              id={`${fieldId}-image`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleFileChange}
            />
            {imageUrl ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- CDN URL rendered directly (AD-13) */}
                <img src={imageUrl} alt="" className="h-24 object-contain" />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setImageUrl(null)}
                  disabled={isUploading || isSubmitting}
                >
                  {admin.removeImageCta}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || isSubmitting || !isOnline}
              >
                {isUploading ? admin.imageUploading : admin.uploadImageCta}
              </Button>
            )}
          </div>

          {error && (
            <p role="alert" id={errorId} className="text-sm text-feedback-incorrect">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="submit" className="min-h-11" disabled={isSubmitting || isUploading || !isOnline}>
              {isSubmitting ? admin.submitting : admin.saveCta}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
