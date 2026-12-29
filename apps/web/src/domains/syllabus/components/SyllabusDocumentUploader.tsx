"use client";
import lessonStyles from '@/components/ui/DocumentLesson.module.css';
import { Button } from '@/shared/components/Button';
import { EngineIcon } from '@/components/ui/EngineIcon';

import { useRef, useState } from "react";
import { CheckCircle2, FileText, Loader2, UploadCloud, X } from "lucide-react";
import {
  isSupportedSyllabusDocument,
  SYLLABUS_SOURCE_DOCUMENT_MAX_FILES,
  SYLLABUS_SOURCE_DOCUMENT_MAX_FILE_BYTES,
  SYLLABUS_SOURCE_DOCUMENT_MAX_TOTAL_BYTES,
  SYLLABUS_SOURCE_DOCUMENT_MAX_TOTAL_CHARACTERS,
  type SyllabusSourceDocument,
} from "../syllabus-source-documents";

interface SyllabusDocumentUploaderProps {
  persistDocuments?: boolean;
  artifactId: string;
  documents: SyllabusSourceDocument[];
  onChange: (documents: SyllabusSourceDocument[]) => void;
  onUploadingChange: (uploading: boolean) => void;
}

export function SyllabusDocumentUploader({
  persistDocuments = false,
  artifactId,
  documents,
  onChange,
  onUploadingChange,
}: SyllabusDocumentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const processFiles = async (selectedFiles: File[]) => {
    setError(null);
    if (selectedFiles.length === 0) return;

    const prospectiveFiles = mergeFileSizes(documents, selectedFiles);
    if (prospectiveFiles.length > SYLLABUS_SOURCE_DOCUMENT_MAX_FILES) {
      setError(`Puedes agregar hasta ${SYLLABUS_SOURCE_DOCUMENT_MAX_FILES} documentos.`);
      return;
    }
    const invalidFile = selectedFiles.find(
      (file) =>
        !isSupportedSyllabusDocument(file) ||
        file.size < 1 ||
        file.size > SYLLABUS_SOURCE_DOCUMENT_MAX_FILE_BYTES,
    );
    if (invalidFile) {
      setError(
        `${invalidFile.name}: usa PDF, DOCX, PPTX o TXT de hasta 15 MB.`,
      );
      return;
    }
    const prospectiveBytes = prospectiveFiles.reduce(
      (total, file) => total + file.sizeBytes,
      0,
    );
    if (prospectiveBytes > SYLLABUS_SOURCE_DOCUMENT_MAX_TOTAL_BYTES) {
      setError("El conjunto de documentos no puede exceder 40 MB.");
      return;
    }

    const formData = new FormData();
    formData.set("artifactId", artifactId);
    if (persistDocuments) formData.set("persistDocuments", "true");
    selectedFiles.forEach((file) => formData.append("files", file));
    setUploading(true);
    onUploadingChange(true);
    try {
      const response = await fetch("/api/syllabus/documents", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json().catch(() => null)) as {
        documents?: SyllabusSourceDocument[];
        error?: string;
        message?: string;
      } | null;
      if (!response.ok || !payload?.documents) {
        throw new Error(
          payload?.message || payload?.error || "No se pudieron procesar los documentos.",
        );
      }

      const nextDocuments = [...documents];
      for (const document of payload.documents) {
        const duplicateIndex = nextDocuments.findIndex(
          (current) =>
            current.filename === document.filename &&
            current.sizeBytes === document.sizeBytes,
        );
        if (duplicateIndex >= 0) nextDocuments[duplicateIndex] = document;
        else nextDocuments.push(document);
      }
      const totalCharacters = nextDocuments.reduce(
        (total, document) => total + document.characterCount,
        0,
      );
      if (totalCharacters > SYLLABUS_SOURCE_DOCUMENT_MAX_TOTAL_CHARACTERS) {
        throw new Error(
          "El texto extraído del conjunto de documentos excede 120,000 caracteres. Quita o reduce algún archivo.",
        );
      }
      onChange(nextDocuments);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "No se pudieron procesar los documentos.",
      );
    } finally {
      setUploading(false);
      onUploadingChange(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <section className={lessonStyles.uploadPanel}>
      <div>
        <h4 className={lessonStyles.title}>
          Documentos fuente
        </h4>
        <p className={lessonStyles.intro}>
          Su contenido será la fuente principal del temario. Puedes combinar hasta 8 archivos.
        </p>
      </div>

      <button
        className={`${lessonStyles.dropzone} ${dragging ? lessonStyles.dragging : ""}`}
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragging(false);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void processFiles(Array.from(event.dataTransfer.files));
        }}
        type="button"
      >
        {uploading ? (
          <EngineIcon icon={Loader2} size="large" className="engine-spinner" />
        ) : (
          <EngineIcon icon={UploadCloud} size="large"  />
        )}
        <span className={lessonStyles.fileName}>
          {uploading ? "Procesando documentos…" : "Selecciona o arrastra varios documentos"}
        </span>
        <span className={lessonStyles.meta}>
          PDF, DOCX, PPTX o TXT · máximo 15 MB por archivo
        </span>
      </button>
      <input
        ref={inputRef}
        accept=".pdf,.docx,.pptx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain"
        className="sr-only" aria-label="Subir documentos fuente"
        multiple
        onChange={(event) => void processFiles(Array.from(event.target.files || []))}
        type="file"
      />

      {documents.length > 0 ? (
        <ul className={lessonStyles.fileList} aria-label="Documentos fuente procesados">
          {documents.map((document) => (
            <li
              className={lessonStyles.fileRow}
              key={document.fileId}
            >
              <EngineIcon icon={FileText} size="compact"  />
              <span className={lessonStyles.fileText}>
                <span className={lessonStyles.fileName}>
                  {document.filename}
                </span>
                <span className={lessonStyles.meta}>
                  {formatBytes(document.sizeBytes)} · {document.characterCount.toLocaleString("es-MX")} caracteres
                </span>
              </span>
              <EngineIcon icon={CheckCircle2} size="compact" className={lessonStyles.success} />
              <Button size="compact" variant="danger"
                aria-label={`Quitar ${document.filename}`}
                className="engine-button--icon"
                onClick={() => onChange(documents.filter((item) => item.fileId !== document.fileId))}
                type="button"
              >
                <EngineIcon icon={X} size="compact"  />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className={lessonStyles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function mergeFileSizes(documents: SyllabusSourceDocument[], files: File[]) {
  const merged = documents.map((document) => ({
    filename: document.filename,
    sizeBytes: document.sizeBytes,
  }));
  for (const file of files) {
    const duplicateIndex = merged.findIndex(
      (current) =>
        current.filename === file.name && current.sizeBytes === file.size,
    );
    if (duplicateIndex >= 0) {
      merged[duplicateIndex] = { filename: file.name, sizeBytes: file.size };
    } else {
      merged.push({ filename: file.name, sizeBytes: file.size });
    }
  }
  return merged;
}
