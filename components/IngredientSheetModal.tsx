'use client'

import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, FlaskConical, Info, Layers, ShieldAlert, X } from 'lucide-react'
import { explainIngredient } from '@/lib/ingredient-intelligence'
import type { FamilyMemberProfile } from '@/lib/family-shield'

interface IngredientSheetModalProps {
  ingredientName: string | null
  onClose: () => void
  familyMembers: FamilyMemberProfile[]
  activePrefs: string[]
  isLight?: boolean
}

export function IngredientSheetModal({
  ingredientName,
  onClose,
  familyMembers,
  activePrefs,
  isLight = false,
}: IngredientSheetModalProps) {
  const detail = ingredientName
    ? explainIngredient(ingredientName, familyMembers, activePrefs)
    : null

  return (
    <AnimatePresence>
      {detail && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-t-[28px] sm:rounded-[28px] border p-5 space-y-4 shadow-2xl ${
              isLight
                ? 'bg-white border-slate-200 text-[#040B08]'
                : 'bg-[#071710] border-[#D1FAE5]/15 text-white'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/15 border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                  <FlaskConical className="w-3 h-3" /> Ingredient Intelligence
                </span>
                <h3 className="text-lg font-black mt-1.5">{detail.ingredient}</h3>
              </div>
              <button
                type="button"
                aria-label="Close ingredient details"
                onClick={onClose}
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                  isLight ? 'bg-slate-100 text-slate-600' : 'bg-white/10 text-[#9BB8AA] hover:text-white'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed">
              <div className={`rounded-2xl p-3.5 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/70 border-white/10'}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#10B981] mb-1">What It Is</div>
                <p className={isLight ? 'text-slate-700' : 'text-[#D1FAE5]'}>{detail.whatItIs}</p>
              </div>

              <div className={`rounded-2xl p-3.5 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/70 border-white/10'}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#10B981] mb-1">Why Manufacturers Add It</div>
                <p className={isLight ? 'text-slate-700' : 'text-[#D1FAE5]'}>{detail.whyAdded}</p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className={`rounded-2xl p-3 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/70 border-white/10'}`}>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#10B981] flex items-center gap-1 mb-1">
                    <Layers className="w-3 h-3" /> Possible Origin
                  </div>
                  <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-[#9BB8AA]'}`}>{detail.possibleOrigin}</p>
                </div>

                <div className={`rounded-2xl p-3 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/70 border-white/10'}`}>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#10B981] flex items-center gap-1 mb-1">
                    <Info className="w-3 h-3" /> Other Names
                  </div>
                  <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-[#9BB8AA]'}`}>
                    {detail.alternativeNames.length > 0 ? detail.alternativeNames.join(', ') : 'Listed directly as named'}
                  </p>
                </div>
              </div>

              {detail.dietaryConflicts.length > 0 && (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-950/25 p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" /> Relevant Dietary Conflicts
                  </div>
                  {detail.dietaryConflicts.map((c) => (
                    <div key={c} className="text-[11px] font-semibold text-rose-200">
                      • {c}
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-3 flex items-start gap-2 text-[11px] text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{detail.uncertaintyNote}</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
