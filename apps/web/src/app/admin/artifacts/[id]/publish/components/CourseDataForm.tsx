'use client';

import { useState, useRef } from 'react';
import { BookOpen, Image as ImageIcon, Loader2, Upload } from 'lucide-react';
import { getErrorMessage } from '@/lib/errors';
import { uploadWithSignedUrl } from '@/lib/storage-upload';
import { THUMBNAIL_UPLOAD_MAX_BYTES } from '@/domains/publication/thumbnail-upload-policy';
import { toast } from 'sonner';
import {
    formatThumbnailUrl,
} from '@/domains/publication/lib/publication-client';
import type { PublicationCourseData } from '@/domains/publication/types/publication.types';
import { EngineSelect } from '@/components/ui/EngineSelect';
import styles from '../PublicationWorkspace.module.css';

interface CourseDataFormProps {
    artifactId: string;
    hybrid: boolean;
    data: PublicationCourseData;
    onDataChange: (update: (data: PublicationCourseData) => PublicationCourseData) => void;
    onUploadChange: (uploading: boolean) => void;
    disabled: boolean;
    lockedEmail?: string;
}

export function CourseDataForm({ artifactId, hybrid, data: formData, onDataChange, onUploadChange, disabled, lockedEmail }: CourseDataFormProps) {

    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || isUploading || disabled) return;

        if (file.size > THUMBNAIL_UPLOAD_MAX_BYTES) {
            toast.error("La imagen no debe superar los 5MB");
            return;
        }

        setIsUploading(true);
        onUploadChange(true);

        try {
            const { publicUrl } = await uploadWithSignedUrl('thumbnails', '', file, {
                artifactId,
                purpose: 'thumbnail',
                upsert: false,
            });

            handleChange('thumbnail_url', publicUrl);
            toast.success("Imagen subida correctamente");
        } catch (error: unknown) {
            console.error('Upload error:', error);
            toast.error(
                `Error al subir imagen: ${getErrorMessage(error, 'Error desconocido')}`,
            );
        } finally {
            setIsUploading(false);
            onUploadChange(false);
        }
    };

    const handleChange = (
        field: keyof PublicationCourseData,
        value: string | number,
    ) => {
        let finalValue: string | number | undefined = value;
        
        // Fix for Google Drive view links to display as image correctly
        if (field === 'thumbnail_url' && typeof finalValue === 'string') {
            finalValue = formatThumbnailUrl(finalValue);
        }

        onDataChange(current => ({ ...current, [field]: finalValue }));
    };

    return (
        <section className={styles.settingsPanel}>
            <div className={styles.panelHeading}>
                <span className={styles.panelIcon} aria-hidden="true">
                    <BookOpen size={17} />
                </span>
                <div>
                    <span className={styles.eyebrow}>Configuración</span>
                    <h3>Datos del curso</h3>
                </div>
            </div>

            <div className={styles.formGrid}>
                {/* Category */}
                <div className={styles.fieldGroup}>
                    <label>
                        Categoría
                    </label>
                    <EngineSelect
                        value={formData.category}
                        onValueChange={(value) => handleChange('category', value)}
                        options={[
                            { value: 'ia', label: 'Inteligencia Artificial' },
                            { value: 'programming', label: 'Programación' },
                            { value: 'data', label: 'Data Science' },
                            { value: 'design', label: 'Diseño' },
                            { value: 'business', label: 'Negocios' },
                            { value: 'marketing', label: 'Marketing' },
                        ]}
                    />
                </div>

                {/* Level */}
                <div className={styles.fieldGroup}>
                    <label>
                        Nivel
                    </label>
                    <EngineSelect
                        value={formData.level}
                        onValueChange={(value) => handleChange('level', value)}
                        options={[
                            { value: 'beginner', label: 'Principiante' },
                            { value: 'intermediate', label: 'Intermedio' },
                            { value: 'advanced', label: 'Avanzado' },
                        ]}
                    />
                </div>

                {/* Instructor Email */}
                <div className={styles.fieldGroup}>
                    <label>
                        {hybrid ? 'Correo del instructor en Academy' : 'Email del Instructor (Soflia)'}
                    </label>
                    <input
                        type="email"
                        placeholder="instructor@soflia.com"
                        readOnly={Boolean(lockedEmail)}
                        className={`${styles.textInput} ${lockedEmail ? styles.lockedInput : ''}`}
                        value={formData.instructor_email}
                        onChange={(e) => {
                            if (!lockedEmail) handleChange('instructor_email', e.target.value);
                        }}
                    />
                    <p className={styles.fieldHint}>
                        {hybrid
                            ? "Academy verifica que este correo corresponda al instructor del taller."
                            : lockedEmail
                                ? "Asociado a tu cuenta de Soflia."
                                : "Debe coincidir con un usuario registrado en Soflia."}
                    </p>
                </div>

                {/* Slug */}
                <div className={styles.fieldGroup}>
                    <label>
                        Slug URL
                    </label>
                    <input
                        type="text"
                        placeholder="intro-machine-learning"
                        className={styles.textInput}
                        value={formData.slug}
                        onChange={(e) => handleChange('slug', e.target.value)}
                    />
                </div>

                {!hybrid && (
                    <div className={styles.fieldGroup}>
                        <label>
                            Precio (USD)
                        </label>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            className={styles.textInput}
                            value={formData.price}
                            onChange={(e) => handleChange('price', parseFloat(e.target.value))}
                        />
                    </div>
                )}

                <div className={`${styles.fieldGroup} ${styles.coverField}`}>
                    <label>
                        {hybrid ? 'Portada del curso (opcional)' : 'Portada del curso'}
                    </label>

                    <div className={styles.coverControls}>
                        {/* Drag & Drop / Upload Area */}
                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleImageUpload}
                            className={styles.hiddenInput}
                            accept="image/png, image/jpeg, image/webp"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isUploading || disabled}
                            className={styles.coverUpload}
                            aria-busy={isUploading}
                        >
                            {formData.thumbnail_url ? (
                                <>
                                    <div className={styles.coverPreview}>
                                        <img src={formData.thumbnail_url} alt="Vista previa de la portada" />
                                        <div className={styles.coverOverlay} />
                                    </div>
                                    <div className={styles.coverAction}>
                                        {isUploading ? (
                                            <Loader2 className="animate-spin" size={24} />
                                        ) : (
                                            <ImageIcon size={24} className="group-hover:scale-110 transition-transform" />
                                        )}
                                        <p>{isUploading ? 'Subiendo portada…' : 'Cambiar portada'}</p>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className={styles.uploadIcon}>
                                        {isUploading ? <Loader2 className="animate-spin" size={24} /> : <Upload size={24} />}
                                    </div>
                                    <div className={styles.uploadCopy}>
                                        <p>
                                            {isUploading ? 'Subiendo...' : 'Subir portada'}
                                        </p>
                                        <small>PNG, JPG o WEBP · máximo 5 MB</small>
                                    </div>
                                </>
                            )}
                        </button>

                        {hybrid ? (formData.thumbnail_url && <button
                            type="button"
                            className={styles.coverRemove}
                            disabled={isUploading || disabled}
                            onClick={() => handleChange('thumbnail_url', '')}
                        >Quitar del borrador</button>) : <div className={styles.urlInputWrap}>
                            <input
                                type="url"
                                placeholder="O pega una URL externa..."
                                className={`${styles.textInput} ${styles.urlInput}`}
                                value={formData.thumbnail_url}
                                onChange={(e) => handleChange('thumbnail_url', e.target.value)}
                            />
                            <div className={styles.inputIcon}>
                                <ImageIcon size={14} />
                            </div>
                        </div>}
                    </div>
                </div>
            </div>
        </section>
    );
}
