"""Generates small demo documents (original text) for trying Bookie: python samples/make_samples.py"""
from pathlib import Path

OUT = Path(__file__).parent

ML = {
"Introduction": [
 "Machine learning is a field of artificial intelligence that builds systems able to improve their performance on a task by learning from data. Instead of following hand-written rules, a machine learning model infers patterns from examples. The learning process adjusts the internal parameters of the model so that its predictions move closer to the desired outputs.",
 "Supervised learning uses labelled examples, where every training input is paired with a correct output. Classification predicts a discrete category, while regression predicts a continuous value. Unsupervised learning works with unlabelled data and looks for structure such as clusters or lower-dimensional representations.",
],
"Training and Generalisation": [
 "A training set is the collection of examples used to fit the parameters of a model. A validation set is held back to tune hyperparameters and compare models. A test set is used once at the end to estimate how well the model generalises to unseen data.",
 "Overfitting occurs when a model memorises noise in the training set and performs poorly on new data. Underfitting occurs when a model is too simple to capture the real pattern. Regularisation reduces overfitting by penalising model complexity, and cross-validation gives a more reliable estimate of generalisation error.",
 "Gradient descent is an optimisation algorithm that repeatedly moves model parameters in the direction that reduces the loss function. The learning rate controls the size of each step. A learning rate that is too large can make training diverge, while one that is too small makes training slow.",
],
"Evaluation Metrics": [
 "Accuracy is the proportion of predictions that are correct, but it can be misleading when classes are imbalanced. Precision is the fraction of predicted positives that are truly positive. Recall is the fraction of actual positives that the model finds. The F1 score is the harmonic mean of precision and recall.",
 "A confusion matrix tabulates true positives, false positives, true negatives and false negatives for a classifier. The ROC curve plots the true positive rate against the false positive rate across decision thresholds, and the area under the curve summarises ranking quality.",
],
"Neural Networks": [
 "A neural network is a model composed of layers of connected units called neurons. Each neuron computes a weighted sum of its inputs and passes the result through an activation function such as ReLU or sigmoid. Backpropagation computes the gradient of the loss with respect to every weight by applying the chain rule backwards through the network.",
 "Convolutional neural networks use shared filters to detect local patterns in images. Recurrent neural networks process sequences by carrying a hidden state from one step to the next. Transformers replace recurrence with self-attention, which lets every position in a sequence weigh information from every other position.",
],
}

def md():
    lines = ["# Introduction to Machine Learning", ""]
    for h, ps in ML.items():
        lines += [f"## {h}", ""] + [p + "\n" for p in ps]
    (OUT / "intro_to_machine_learning.md").write_text("\n".join(lines), encoding="utf-8")

def docx():
    from docx import Document
    d = Document(); d.add_heading("Introduction to Machine Learning", 0)
    for h, ps in ML.items():
        d.add_heading(h, 1)
        for p in ps: d.add_paragraph(p)
    d.save(OUT / "intro_to_machine_learning.docx")

def pdf():
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import SimpleDocTemplate, Paragraph, PageBreak, Spacer
    st = getSampleStyleSheet(); story = [Paragraph("Introduction to Machine Learning", st["Title"])]
    for i, (h, ps) in enumerate(ML.items()):
        story.append(Paragraph(h, st["Heading1"]))
        for p in ps: story += [Paragraph(p, st["BodyText"]), Spacer(1, 8)]
        if i < len(ML) - 1: story.append(PageBreak())
    SimpleDocTemplate(str(OUT / "intro_to_machine_learning.pdf"), pagesize=A4).build(story)

if __name__ == "__main__":
    md(); docx(); pdf(); print("Sample files written to", OUT)
