#ifndef MISSIONSELECTION_H
#define MISSIONSELECTION_H

#include <QWidget>

namespace Ui {
class MissionSelection;
}

class MissionSelection : public QWidget
{
    Q_OBJECT

public:
    explicit MissionSelection(QWidget *parent = nullptr);
    ~MissionSelection();

public slots:
    void search(const QString &str);
    void refresh(const QString &str);

signals:
    void selected(int row);

private:
    Ui::MissionSelection *ui;
};

#endif // MISSIONSELECTION_H
