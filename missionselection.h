#ifndef MISSIONSELECTION_H
#define MISSIONSELECTION_H

#include <QList>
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

signals:
    void selectMission(int row);

private:
    Ui::MissionSelection *ui;
};

#endif // MISSIONSELECTION_H
